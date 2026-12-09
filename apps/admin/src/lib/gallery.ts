import type { GalleryVisibility, ModerationStatus } from '@wedding/contracts';
import {
  classifyGalleryStatus,
  xhrTransport,
  type GalleryFailure,
  type GalleryResult,
} from '@wedding/site-kit';
import type { Photo } from '@wedding/contracts';

export const VISIBILITY_NAMES: Record<GalleryVisibility, string> = {
  PUBLIC: 'Открыт всем',
  INVITATION_ONLY: 'Только по приглашению',
  PRIVATE: 'Скрыт (видит только пара)',
};

export const VISIBILITY_ITEMS = (Object.keys(VISIBILITY_NAMES) as GalleryVisibility[]).map(
  (value) => ({ value, label: VISIBILITY_NAMES[value] }),
);

export const STATUS_NAMES: Record<ModerationStatus, string> = {
  PENDING: 'Ждёт проверки',
  APPROVED: 'Показывается гостям',
  REJECTED: 'Отклонено',
};

export const UPLOAD_ERRORS: Record<GalleryFailure, string> = {
  'not-found': 'Альбом не найден. Обновите страницу',
  conflict: 'Галерея выключена или достигнут предел свадьбы',
  'too-large': 'Файл больше 20 МБ',
  unsupported: 'Подходят только JPEG, PNG и WebP, не больше 50 мегапикселей',
  rejected: 'Файл не принят',
  'rate-limited': 'Слишком много попыток. Попробуйте позже',
  'network-error': 'Нет связи с API. Попробуйте ещё раз',
  'server-error': 'Ошибка на стороне API. Попробуйте позже',
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024 ** 2) return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} МБ`;
  return `${(bytes / 1024 ** 3).toFixed(1)} ГБ`;
}

// Один файл — один запрос, тело запроса — сам файл; ход отправки виден по XMLHttpRequest
export async function uploadAlbumPhoto(
  weddingId: string,
  albumId: string,
  file: Blob,
  onProgress: (fraction: number) => void,
): Promise<GalleryResult<Photo>> {
  try {
    const response = await xhrTransport({
      url: `/api/weddings/${encodeURIComponent(weddingId)}/albums/${encodeURIComponent(albumId)}/photos`,
      headers: { 'content-type': file.type || 'application/octet-stream' },
      body: file,
      onProgress,
    });
    if (response.status === 201) return { kind: 'ok', data: (await response.json()) as Photo };
    return { kind: classifyGalleryStatus(response.status) };
  } catch {
    return { kind: 'network-error' };
  }
}
