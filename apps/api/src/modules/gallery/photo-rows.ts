import type { Photo } from '@wedding/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import { iso } from '../../shared/iso.js';
import type { MediaLinks } from '../../infrastructure/storage/media-urls.js';

export const photoSelect = {
  id: true,
  weddingId: true,
  albumId: true,
  moderationStatus: true,
  uploadedAt: true,
  mediaAsset: {
    select: { id: true, mimeType: true, sizeBytes: true, width: true, height: true },
  },
  uploadedBy: { select: { id: true, household: { select: { name: true } } } },
} satisfies Prisma.GalleryPhotoSelect;

export type PhotoRow = Prisma.GalleryPhotoGetPayload<{ select: typeof photoSelect }>;

// Фото для пары: все статусы, размер и автор; ссылки подписаны и недолговечны
export function toPhoto(row: PhotoRow, links: MediaLinks): Photo {
  return {
    id: row.id,
    albumId: row.albumId,
    status: row.moderationStatus,
    uploadedAt: iso(row.uploadedAt)!,
    width: row.mediaAsset.width,
    height: row.mediaAsset.height,
    mimeType: row.mediaAsset.mimeType,
    sizeBytes: Number(row.mediaAsset.sizeBytes),
    thumbUrl: links.thumbUrl,
    displayUrl: links.displayUrl,
    uploadedBy: row.uploadedBy
      ? { invitationId: row.uploadedBy.id, householdName: row.uploadedBy.household.name }
      : null,
  };
}
