import { Inject, Injectable } from '@nestjs/common';
import { PREVIEW_KEY_PATTERN, PREVIEW_KEY_TTL_MS } from '@wedding/contracts';
import {
  keyBytes,
  sign,
  toEpochSeconds,
  verifySignature,
} from '../../infrastructure/storage/media-signature.js';
import type { AppConfig } from '../../shared/config.js';
import { APP_CONFIG } from '../../shared/config.module.js';

// Ключ предпросмотра черновика (ADR-04 плана site-content): <срок>.<подпись>. Подпись
// связывает ключ со свадьбой, поэтому к чужому сайту он не подходит. В базе не хранится.
@Injectable()
export class PreviewKeys {
  private readonly key: Buffer;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.key = keyBytes(config.MEDIA_URL_KEY);
  }

  issue(weddingId: string, now = new Date()): { key: string; expiresAt: Date } {
    const expiresAt = new Date(now.getTime() + PREVIEW_KEY_TTL_MS);
    const expires = toEpochSeconds(expiresAt);
    const signature = sign(this.key, 'preview', `${weddingId.toLowerCase()}:${expires}`);

    return { key: `${expires}.${signature}`, expiresAt };
  }

  verify(weddingId: string, key: string | undefined, now = new Date()): boolean {
    if (!key || !PREVIEW_KEY_PATTERN.test(key)) return false;
    const [expires, signature] = key.split('.') as [string, string];
    if (Number(expires) <= toEpochSeconds(now)) return false;

    return verifySignature(this.key, 'preview', `${weddingId.toLowerCase()}:${expires}`, signature);
  }
}
