import { Inject, Injectable } from '@nestjs/common';
import {
  FILE_STORAGE,
  PUBLIC_VARIANTS,
  variantKey,
  type FileStorage,
  type PublicVariant,
} from './file-storage.js';

// Срок жизни ссылок на файлы: 15 минут (ADR-03)
export const MEDIA_URL_TTL_MS = 15 * 60 * 1000;

export interface MediaLinks {
  thumbUrl: string;
  displayUrl: string;
}

@Injectable()
export class MediaUrls {
  constructor(@Inject(FILE_STORAGE) private readonly storage: FileStorage) {}

  expiresAt(now = new Date()): Date {
    return new Date(now.getTime() + MEDIA_URL_TTL_MS);
  }

  // Ссылки на варианты, которые видят гости; оригинал здесь не появляется никогда
  async links(
    asset: { id: string; weddingId: string },
    expiresAt: Date = this.expiresAt(),
  ): Promise<MediaLinks> {
    const [thumbUrl, displayUrl] = await Promise.all(
      PUBLIC_VARIANTS.map((variant) =>
        this.storage.readUrl(variantKey(asset.weddingId, asset.id, variant), expiresAt),
      ),
    );

    return { thumbUrl: thumbUrl!, displayUrl: displayUrl! };
  }
}

export const isPublicVariant = (value: string): value is PublicVariant =>
  (PUBLIC_VARIANTS as readonly string[]).includes(value);
