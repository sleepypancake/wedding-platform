import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { UnlockAlbumResponse } from '@wedding/contracts';
import {
  keyBytes,
  sign,
  toEpochSeconds,
  verifySignature,
} from '../../infrastructure/storage/media-signature.js';
import type { AppConfig } from '../../shared/config.js';
import { APP_CONFIG } from '../../shared/config.module.js';

// Правильный пароль даёт доступ к одному альбому на 12 часов (ADR-03)
export const ALBUM_ACCESS_TTL_MS = 12 * 60 * 60 * 1000;

// Отпечаток пароля: после смены или снятия пароля прежние отметки перестают работать
const fingerprint = (passwordHash: string) =>
  createHash('sha256').update(passwordHash).digest('base64url').slice(0, 16);

// Отметка доступа: <срок>.<отпечаток пароля>.<подпись>. Привязана к альбому подписью;
// сам пароль в ней не содержится.
@Injectable()
export class AlbumAccess {
  private readonly key: Buffer;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.key = keyBytes(config.MEDIA_URL_KEY);
  }

  issue(albumId: string, passwordHash: string, now = new Date()): UnlockAlbumResponse {
    const expiresAt = new Date(now.getTime() + ALBUM_ACCESS_TTL_MS);
    const expires = toEpochSeconds(expiresAt);
    const print = fingerprint(passwordHash);
    const signature = sign(this.key, 'album', `${albumId}:${expires}:${print}`);

    return { access: `${expires}.${print}.${signature}`, expiresAt: expiresAt.toISOString() };
  }

  verify(
    albumId: string,
    passwordHash: string,
    token: string | undefined,
    now = new Date(),
  ): boolean {
    const [expires, print, signature, extra] = token?.split('.') ?? [];
    if (!expires || !print || !signature || extra !== undefined) return false;
    if (!/^\d{1,12}$/.test(expires) || Number(expires) <= toEpochSeconds(now)) return false;
    if (print !== fingerprint(passwordHash)) return false;

    return verifySignature(this.key, 'album', `${albumId}:${expires}:${print}`, signature);
  }
}
