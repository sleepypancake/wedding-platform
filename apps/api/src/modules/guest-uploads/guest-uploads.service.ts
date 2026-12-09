import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  GUEST_PHOTOS_PER_INVITATION_LIMIT,
  GUEST_PHOTOS_PER_WEDDING_LIMIT,
  type GuestUpload,
  type GuestUploads,
} from '@wedding/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { MediaUrls } from '../../infrastructure/storage/media-urls.js';
import { iso } from '../../shared/iso.js';
import { lockWedding } from '../../shared/locks.js';
import { GalleryModules } from '../gallery/gallery-modules.js';
import { PhotoIngest } from '../gallery/photo-ingest.js';
import { activeInvitationWhere } from '../rsvp/active-invitation.js';

// Негодный токен — всегда один и тот же ответ (ADR-01 приглашений)
const invalidLink = () => new NotFoundException();

export interface UploadContext {
  invitationId: string;
  weddingId: string;
  albumId: string;
}

const uploadSelect = {
  id: true,
  weddingId: true,
  moderationStatus: true,
  uploadedAt: true,
  mediaAsset: { select: { id: true, width: true, height: true } },
} satisfies Prisma.GalleryPhotoSelect;

type Row = Prisma.GalleryPhotoGetPayload<{ select: typeof uploadSelect }>;

// Фото от гостей (ADR-04): по ссылке приглашения, всегда на проверку, в альбом из настроек
// модуля. Гость видит и удаляет только свои.
@Injectable()
export class GuestUploadsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(GalleryModules) private readonly modules: GalleryModules,
    @Inject(MediaUrls) private readonly urls: MediaUrls,
    @Inject(PhotoIngest) private readonly ingest: PhotoIngest,
  ) {}

  async list(token: string): Promise<GuestUploads> {
    const invitation = await this.invitation(token);
    const [albumId, rows] = await Promise.all([
      this.targetAlbum(invitation.weddingId),
      this.prisma.galleryPhoto.findMany({
        where: { weddingId: invitation.weddingId, uploadedByInvitationId: invitation.id },
        select: uploadSelect,
        orderBy: [{ uploadedAt: 'asc' }, { id: 'asc' }],
      }),
    ]);
    const expiresAt = this.urls.expiresAt();

    return {
      enabled: albumId !== null,
      remaining: Math.max(0, GUEST_PHOTOS_PER_INVITATION_LIMIT - rows.length),
      items: await Promise.all(rows.map((row) => this.present(row, expiresAt))),
    };
  }

  // Проверка до чтения файла: выключенная загрузка и исчерпанный предел не заставляют ждать тело
  async prepare(token: string): Promise<UploadContext> {
    const invitation = await this.invitation(token);
    const albumId = await this.targetAlbum(invitation.weddingId);
    if (!albumId) throw new ConflictException('Загрузка фото гостями сейчас выключена');

    const mine = await this.prisma.galleryPhoto.count({
      where: { weddingId: invitation.weddingId, uploadedByInvitationId: invitation.id },
    });
    if (mine >= GUEST_PHOTOS_PER_INVITATION_LIMIT) throw this.invitationLimit();

    return { invitationId: invitation.id, weddingId: invitation.weddingId, albumId };
  }

  async upload(token: string, context: UploadContext, bytes: Buffer): Promise<GuestUpload> {
    const row = await this.ingest.ingest({
      weddingId: context.weddingId,
      albumId: context.albumId,
      bytes,
      // автоодобрения нет: фото видит только пара, пока не одобрит (ADR-04)
      status: 'PENDING',
      invitationId: context.invitationId,
      checkLimits: async (tx) => {
        // ссылку могли отозвать, пока файл обрабатывался
        const active = await tx.invitation.findFirst({
          where: { id: context.invitationId, ...activeInvitationWhere(token) },
          select: { id: true },
        });
        if (!active) throw invalidLink();

        const mine = await tx.galleryPhoto.count({
          where: { weddingId: context.weddingId, uploadedByInvitationId: context.invitationId },
        });
        if (mine >= GUEST_PHOTOS_PER_INVITATION_LIMIT) throw this.invitationLimit();
        const inAlbum = await tx.galleryPhoto.count({
          where: { weddingId: context.weddingId, albumId: context.albumId },
        });
        if (inAlbum >= GUEST_PHOTOS_PER_WEDDING_LIMIT) {
          throw new ConflictException('В альбоме для фото гостей больше нет места');
        }
      },
    });

    return this.present(row);
  }

  // Сначала запись в базе, потом файлы (ADR-05); чужое фото — как несуществующее
  async remove(token: string, photoId: string): Promise<void> {
    const invitation = await this.invitation(token);
    const assetId = await this.prisma.$transaction(async (tx) => {
      await lockWedding(tx, invitation.weddingId);
      const photo = await tx.galleryPhoto.findFirst({
        where: {
          id: photoId,
          weddingId: invitation.weddingId,
          uploadedByInvitationId: invitation.id,
        },
        select: { mediaAssetId: true },
      });
      if (!photo) throw new NotFoundException();
      await tx.mediaAsset.delete({ where: { id: photo.mediaAssetId } });

      return photo.mediaAssetId;
    });

    await this.ingest.removeFiles(invitation.weddingId, assetId);
  }

  private invitationLimit() {
    return new ConflictException(
      `Можно загрузить не больше ${GUEST_PHOTOS_PER_INVITATION_LIMIT} фото по одному приглашению`,
    );
  }

  private async invitation(token: string) {
    const invitation = await this.prisma.invitation.findFirst({
      where: activeInvitationWhere(token),
      select: { id: true, weddingId: true },
    });
    if (!invitation) throw invalidLink();
    return invitation;
  }

  // Альбом для фото гостей, если загрузка включена: галерея и модуль включены, альбом есть
  private async targetAlbum(weddingId: string): Promise<string | null> {
    const [gallery, uploads] = await Promise.all([
      this.modules.isEnabled(weddingId, 'GALLERY'),
      this.modules.get(weddingId, 'GUEST_UPLOADS'),
    ]);
    if (!gallery || !uploads.enabled || !uploads.albumId) return null;
    const album = await this.prisma.galleryAlbum.findFirst({
      where: { id: uploads.albumId, weddingId },
      select: { id: true },
    });

    return album?.id ?? null;
  }

  private async present(
    row: Pick<Row, 'id' | 'weddingId' | 'moderationStatus' | 'uploadedAt' | 'mediaAsset'>,
    expiresAt = this.urls.expiresAt(),
  ): Promise<GuestUpload> {
    const { thumbUrl } = await this.urls.links(
      { id: row.mediaAsset.id, weddingId: row.weddingId },
      expiresAt,
    );

    return {
      id: row.id,
      status: row.moderationStatus,
      uploadedAt: iso(row.uploadedAt)!,
      width: row.mediaAsset.width,
      height: row.mediaAsset.height,
      thumbUrl,
    };
  }
}
