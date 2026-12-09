import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { type ModerationStatus, type Photo, type UpdatePhotoRequest } from '@wedding/contracts';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import {
  FILE_STORAGE,
  variantKey,
  type FileStorage,
} from '../../infrastructure/storage/file-storage.js';
import { MediaUrls } from '../../infrastructure/storage/media-urls.js';
import { lockWedding } from '../../shared/locks.js';
import { galleryDisabled, GalleryModules } from './gallery-modules.js';
import { PhotoIngest } from './photo-ingest.js';
import { photoSelect, toPhoto, type PhotoRow } from './photo-rows.js';

const photoNotFound = () => new NotFoundException('Фото нет в этой свадьбе');
const albumNotFound = () => new NotFoundException('Альбома нет в этой свадьбе');

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

// Каждый запрос ограничен weddingId: чужие альбом и фото — то же, что несуществующие
@Injectable()
export class PhotosService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    @Inject(MediaUrls) private readonly urls: MediaUrls,
    @Inject(GalleryModules) private readonly modules: GalleryModules,
    @Inject(PhotoIngest) private readonly ingest: PhotoIngest,
  ) {}

  // Фото одного альбома, все статусы, в порядке загрузки
  async listAlbum(weddingId: string, albumId: string): Promise<Photo[]> {
    const album = await this.prisma.galleryAlbum.findFirst({
      where: { id: albumId, weddingId },
      select: { id: true },
    });
    if (!album) throw albumNotFound();

    return this.present(
      await this.prisma.galleryPhoto.findMany({
        where: { weddingId, albumId },
        select: photoSelect,
        orderBy: [{ uploadedAt: 'asc' }, { id: 'asc' }],
      }),
    );
  }

  // Фото всех альбомов; с status=PENDING это очередь проверки
  async list(weddingId: string, status?: ModerationStatus): Promise<Photo[]> {
    return this.present(
      await this.prisma.galleryPhoto.findMany({
        where: { weddingId, moderationStatus: status },
        select: photoSelect,
        orderBy: [{ uploadedAt: 'asc' }, { id: 'asc' }],
      }),
    );
  }

  // Проверка до чтения файла: выключенная галерея и чужой альбом не заставляют ждать загрузку
  async assertCanUpload(weddingId: string, albumId: string): Promise<void> {
    if (!(await this.modules.isEnabled(weddingId, 'GALLERY'))) throw galleryDisabled();
    const album = await this.prisma.galleryAlbum.findFirst({
      where: { id: albumId, weddingId },
      select: { id: true },
    });
    if (!album) throw albumNotFound();
  }

  async upload(weddingId: string, albumId: string, bytes: Buffer): Promise<Photo> {
    const row = await this.ingest.ingest({
      weddingId,
      albumId,
      bytes,
      // фото пары не ждут проверки
      status: 'APPROVED',
      invitationId: null,
    });

    return (await this.present([row]))[0]!;
  }

  async update(weddingId: string, photoId: string, request: UpdatePhotoRequest): Promise<Photo> {
    const row = await this.prisma.$transaction(async (tx) => {
      await lockWedding(tx, weddingId);
      const photo = await tx.galleryPhoto.findFirst({
        where: { id: photoId, weddingId },
        select: { id: true },
      });
      if (!photo) throw photoNotFound();
      if (request.albumId) {
        const album = await tx.galleryAlbum.findFirst({
          where: { id: request.albumId, weddingId },
          select: { id: true },
        });
        // перенос в чужой альбом — как в несуществующий
        if (!album) throw albumNotFound();
      }

      return tx.galleryPhoto.update({
        where: { id: photoId },
        data: { moderationStatus: request.status, albumId: request.albumId },
        select: photoSelect,
      });
    });

    return (await this.present([row]))[0]!;
  }

  // Сначала запись в базе, потом файлы (ADR-05)
  async remove(weddingId: string, photoId: string): Promise<void> {
    const assetId = await this.prisma.$transaction(async (tx) => {
      await lockWedding(tx, weddingId);
      const photo = await tx.galleryPhoto.findFirst({
        where: { id: photoId, weddingId },
        select: { id: true, mediaAssetId: true },
      });
      if (!photo) throw photoNotFound();
      // фото уходит вместе с записью о файле
      await tx.mediaAsset.delete({ where: { id: photo.mediaAssetId } });

      return photo.mediaAssetId;
    });

    await this.ingest.removeFiles(weddingId, assetId);
  }

  // Оригинал видит и скачивает только пара (ADR-02)
  async original(
    weddingId: string,
    photoId: string,
  ): Promise<{ bytes: Buffer; mimeType: string; filename: string }> {
    const photo = await this.prisma.galleryPhoto.findFirst({
      where: { id: photoId, weddingId },
      select: { id: true, mediaAsset: { select: { id: true, mimeType: true } } },
    });
    if (!photo) throw photoNotFound();

    const bytes = await this.storage.get(variantKey(weddingId, photo.mediaAsset.id, 'original'));
    if (!bytes) throw new NotFoundException('Файл не найден в хранилище');

    return {
      bytes,
      mimeType: photo.mediaAsset.mimeType,
      filename: `photo-${photo.id}.${EXTENSIONS[photo.mediaAsset.mimeType] ?? 'bin'}`,
    };
  }

  private async present(rows: PhotoRow[]): Promise<Photo[]> {
    const expiresAt = this.urls.expiresAt();

    return Promise.all(
      rows.map(async (row) =>
        toPhoto(
          row,
          await this.urls.links({ id: row.mediaAsset.id, weddingId: row.weddingId }, expiresAt),
        ),
      ),
    );
  }
}
