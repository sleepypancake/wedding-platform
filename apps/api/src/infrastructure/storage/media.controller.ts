import {
  Controller,
  Get,
  Header,
  Inject,
  NotFoundException,
  Param,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { AppConfig } from '../../shared/config.js';
import { APP_CONFIG } from '../../shared/config.module.js';
import { Public } from '../../modules/auth/public.decorator.js';
import { FILE_STORAGE, isValidKey, type FileStorage } from './file-storage.js';
import { verifyMediaUrl } from './local-storage.js';
import { keyBytes } from './media-signature.js';
import { isPublicVariant } from './media-urls.js';

const KEY_SHAPE = /^weddings\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/([a-z]+)$/;

// Файлы драйвера local по подписанным ссылкам. Нужна подпись и неистёкший срок; отдаются только
// варианты для гостей, оригинал — никогда (ADR-03). При драйвере s3 маршрута нет: ссылки ведут к
// провайдеру. Любая причина отказа — одинаковый 404.
@ApiExcludeController()
@Public()
@Controller('media')
export class MediaController {
  constructor(
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get('*path')
  @Header('Content-Type', 'image/webp')
  @Header('X-Content-Type-Options', 'nosniff')
  // ссылка сама живёт недолго; браузер может держать картинку у себя недолго
  @Header('Cache-Control', 'private, max-age=300')
  async read(
    @Param('path') path: string[] | string,
    @Query('exp') exp?: string,
    @Query('sig') sig?: string,
  ): Promise<StreamableFile> {
    const key = Array.isArray(path) ? path.join('/') : path;
    const variant = KEY_SHAPE.exec(key)?.[1];

    if (
      this.config.STORAGE_DRIVER !== 'local' ||
      !isValidKey(key) ||
      !variant ||
      !isPublicVariant(variant) ||
      typeof exp !== 'string' ||
      typeof sig !== 'string' ||
      !verifyMediaUrl(keyBytes(this.config.MEDIA_URL_KEY), key, exp, sig)
    ) {
      throw new NotFoundException();
    }

    const file = await this.storage.get(key);
    if (!file) throw new NotFoundException();

    return new StreamableFile(file);
  }
}
