import { Global, Module } from '@nestjs/common';
import type { AppConfig, StorageConfig } from '../../shared/config.js';
import { APP_CONFIG } from '../../shared/config.module.js';
import type { FileStorage } from './file-storage.js';
import { FILE_STORAGE } from './file-storage.js';
import { LocalStorage } from './local-storage.js';
import { keyBytes } from './media-signature.js';
import { MediaUrls } from './media-urls.js';
import { MediaController } from './media.controller.js';
import { S3Storage } from './s3-storage.js';

// Драйвер выбирается настройкой STORAGE_DRIVER (ADR-01); для local ключ подписи — MEDIA_URL_KEY
export function createStorage(config: StorageConfig, mediaUrlKey: string | undefined): FileStorage {
  if (config.STORAGE_DRIVER === 's3') {
    // обязательность переменных проверяет конфигурация
    return S3Storage.create({
      endpoint: config.S3_ENDPOINT!,
      bucket: config.S3_BUCKET!,
      accessKeyId: config.S3_ACCESS_KEY_ID!,
      secretAccessKey: config.S3_SECRET_ACCESS_KEY!,
      region: config.S3_REGION,
    });
  }
  if (!mediaUrlKey) throw new Error('Для драйвера local нужен MEDIA_URL_KEY');

  return new LocalStorage(config.STORAGE_DIR, keyBytes(mediaUrlKey));
}

@Global()
@Module({
  controllers: [MediaController],
  providers: [
    {
      provide: FILE_STORAGE,
      useFactory: (config: AppConfig) => createStorage(config, config.MEDIA_URL_KEY),
      inject: [APP_CONFIG],
    },
    MediaUrls,
  ],
  exports: [FILE_STORAGE, MediaUrls],
})
export class StorageModule {}
