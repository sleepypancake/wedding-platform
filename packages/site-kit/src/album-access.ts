import { safeGet, safeRemove, safeSet, type StorageLike } from './storage.js';

const PREFIX = 'wedding-album-access:';

// Отметка доступа к альбому с паролем (ADR-03) хранится на время вкладки. Сам пароль не
// хранится нигде. Просроченная отметка считается отсутствующей.
export function saveAlbumAccess(
  storage: StorageLike | null | undefined,
  albumId: string,
  access: { access: string; expiresAt: string },
): void {
  safeSet(storage, `${PREFIX}${albumId}`, JSON.stringify(access));
}

export function readAlbumAccess(
  storage: StorageLike | null | undefined,
  albumId: string,
  now: Date = new Date(),
): string | null {
  const raw = safeGet(storage, `${PREFIX}${albumId}`);
  if (!raw) return null;

  try {
    const value = JSON.parse(raw) as { access?: unknown; expiresAt?: unknown };
    if (typeof value.access !== 'string' || typeof value.expiresAt !== 'string') return null;
    if (!(Date.parse(value.expiresAt) > now.getTime())) {
      safeRemove(storage, `${PREFIX}${albumId}`);
      return null;
    }
    return value.access;
  } catch {
    return null;
  }
}

export function forgetAlbumAccess(storage: StorageLike | null | undefined, albumId: string): void {
  safeRemove(storage, `${PREFIX}${albumId}`);
}
