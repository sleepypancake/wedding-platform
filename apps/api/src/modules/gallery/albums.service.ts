import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ALBUMS_PER_WEDDING_LIMIT,
  type Album,
  type CreateAlbumRequest,
  type GalleryVisibility,
  type UpdateAlbumRequest,
} from '@wedding/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { iso } from '../../shared/iso.js';
import { lockWedding } from '../../shared/locks.js';
import { hashPassword } from '../auth/password.js';
import { PhotoIngest } from './photo-ingest.js';

const albumSelect = {
  id: true,
  name: true,
  visibility: true,
  passwordHash: true,
  sortOrder: true,
  createdAt: true,
} satisfies Prisma.GalleryAlbumSelect;

type Row = Prisma.GalleryAlbumGetPayload<{ select: typeof albumSelect }>;

const albumNotFound = () => new NotFoundException('Альбома нет в этой свадьбе');
const NAME_ORDER = [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] as const;

// Галерея у свадьбы одна и создаётся при первом обращении; из API её не видно (ADR-03).
// Вызывается под блокировкой свадьбы: две одновременные записи не создадут две галереи.
export async function ensureGallery(
  tx: Prisma.TransactionClient,
  weddingId: string,
): Promise<string> {
  const existing = await tx.gallery.findFirst({
    where: { weddingId },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  if (existing) return existing.id;

  return (await tx.gallery.create({ data: { weddingId, name: 'Галерея' }, select: { id: true } }))
    .id;
}

const FILE_REMOVAL_BATCH = 20;

@Injectable()
export class AlbumsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PhotoIngest) private readonly ingest: PhotoIngest,
  ) {}

  async list(weddingId: string): Promise<Album[]> {
    const rows = await this.prisma.galleryAlbum.findMany({
      where: { weddingId },
      select: albumSelect,
      orderBy: [...NAME_ORDER],
    });

    return this.present(weddingId, rows);
  }

  async create(weddingId: string, request: CreateAlbumRequest): Promise<Album> {
    const visibility = request.visibility ?? 'PRIVATE';
    const passwordHash = await this.passwordHashFor(visibility, request.password);

    const row = await this.prisma.$transaction(async (tx) => {
      await lockWedding(tx, weddingId);
      const galleryId = await ensureGallery(tx, weddingId);
      const { _count, _max } = await tx.galleryAlbum.aggregate({
        where: { weddingId },
        _count: true,
        _max: { sortOrder: true },
      });
      if (_count >= ALBUMS_PER_WEDDING_LIMIT) {
        throw new ConflictException(`Достигнут предел: ${ALBUMS_PER_WEDDING_LIMIT} альбомов`);
      }

      return tx.galleryAlbum.create({
        data: {
          weddingId,
          galleryId,
          name: request.name,
          visibility,
          passwordHash,
          sortOrder: (_max.sortOrder ?? -1) + 1,
        },
        select: albumSelect,
      });
    });

    return (await this.present(weddingId, [row]))[0]!;
  }

  async update(weddingId: string, albumId: string, request: UpdateAlbumRequest): Promise<Album> {
    const row = await this.prisma.$transaction(async (tx) => {
      await lockWedding(tx, weddingId);
      const album = await tx.galleryAlbum.findFirst({
        where: { id: albumId, weddingId },
        select: albumSelect,
      });
      if (!album) throw albumNotFound();

      const visibility = request.visibility ?? album.visibility;
      let passwordHash = album.passwordHash;
      if (request.password !== undefined) {
        passwordHash = await this.passwordHashFor(visibility, request.password);
      } else if (visibility !== 'PUBLIC') {
        // пароль нужен только открытому альбому: при закрытии он сбрасывается (ADR-03)
        passwordHash = null;
      }

      return tx.galleryAlbum.update({
        where: { id: albumId },
        data: { name: request.name, visibility, passwordHash },
        select: albumSelect,
      });
    });

    return (await this.present(weddingId, [row]))[0]!;
  }

  // Порядок задаётся списком всех альбомов свадьбы; чужой или неполный список — отказ
  async reorder(weddingId: string, albumIds: string[]): Promise<Album[]> {
    await this.prisma.$transaction(async (tx) => {
      await lockWedding(tx, weddingId);
      const existing = await tx.galleryAlbum.findMany({
        where: { weddingId },
        select: { id: true },
      });
      const same =
        new Set(albumIds).size === albumIds.length &&
        albumIds.length === existing.length &&
        existing.every(({ id }) => albumIds.includes(id));
      if (!same) throw new BadRequestException('Нужен полный список альбомов этой свадьбы');

      for (const [sortOrder, id] of albumIds.entries()) {
        await tx.galleryAlbum.update({ where: { id }, data: { sortOrder } });
      }
    });

    return this.list(weddingId);
  }

  // Сначала запись в базе, потом файлы (ADR-05)
  async remove(weddingId: string, albumId: string): Promise<void> {
    const assetIds = await this.prisma.$transaction(async (tx) => {
      await lockWedding(tx, weddingId);
      const album = await tx.galleryAlbum.findFirst({
        where: { id: albumId, weddingId },
        select: { id: true, photos: { select: { mediaAssetId: true } } },
      });
      if (!album) throw albumNotFound();

      const ids = album.photos.map((photo) => photo.mediaAssetId);
      // фото уходят вместе с альбомом, записи о файлах — отдельно
      await tx.galleryAlbum.delete({ where: { id: albumId } });
      await tx.mediaAsset.deleteMany({ where: { id: { in: ids }, weddingId } });
      // альбом для фото гостей больше не существует
      await tx.weddingModule.updateMany({
        where: { weddingId, moduleKey: 'GUEST_UPLOADS' },
        data: { config: { albumId: null } },
      });

      return ids;
    });

    // пачками: в альбоме могут быть сотни фото, по три файла на каждое
    for (let from = 0; from < assetIds.length; from += FILE_REMOVAL_BATCH) {
      await Promise.all(
        assetIds
          .slice(from, from + FILE_REMOVAL_BATCH)
          .map((assetId) => this.ingest.removeFiles(weddingId, assetId)),
      );
    }
  }

  private async passwordHashFor(
    visibility: GalleryVisibility,
    password: string | null | undefined,
  ): Promise<string | null> {
    if (password === undefined || password === null) return null;
    if (visibility !== 'PUBLIC') {
      throw new BadRequestException('Пароль можно задать только открытому альбому');
    }
    return hashPassword(password);
  }

  private async present(weddingId: string, rows: Row[]): Promise<Album[]> {
    const counts = await this.prisma.galleryPhoto.groupBy({
      by: ['albumId', 'moderationStatus'],
      where: { weddingId, albumId: { in: rows.map((row) => row.id) } },
      _count: true,
    });
    const count = (albumId: string, status: string) =>
      counts.find((item) => item.albumId === albumId && item.moderationStatus === status)?._count ??
      0;

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      visibility: row.visibility,
      hasPassword: row.passwordHash !== null,
      sortOrder: row.sortOrder,
      photoCount: count(row.id, 'APPROVED'),
      pendingCount: count(row.id, 'PENDING'),
      createdAt: iso(row.createdAt)!,
    }));
  }
}
