import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  Req,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import {
  contentMediaSchema,
  contentMediaVariantSchema,
  createWebsiteRequestSchema,
  previewKeySchema,
  publishRejectedSchema,
  saveSectionRequestSchema,
  UPLOAD_CONTENT_TYPES,
  UPLOAD_MAX_BYTES,
  websiteSchema,
  websiteSectionSchema,
  type ContentMedia,
  type CreateWebsiteRequest,
  type PreviewKey,
  type SaveSectionRequest,
  type Website,
  type WebsiteSection,
} from '@wedding/contracts';
import type { IncomingMessage } from 'node:http';
import {
  FILE_STORAGE,
  variantKey,
  type FileStorage,
} from '../../infrastructure/storage/file-storage.js';
import { IdPipe } from '../../shared/id.pipe.js';
import { readBody } from '../../shared/read-body.js';
import { RequirePermission } from '../access/require-permission.decorator.js';
import type { HttpRequest } from '../auth/auth-user.js';
import { WebsiteService } from './website.service.js';

const SECTION_KEY = /^[A-Za-z][A-Za-z0-9]{0,39}$/;

// Наполнение сайта свадьбы в админке (ADR-03, ADR-05 плана site-content)
@ApiTags('website')
@ApiUnauthorizedResponse({ description: 'Нет действующей сессии' })
@ApiForbiddenResponse({ description: 'Нет права или запрос с чужого источника' })
@ApiNotFoundResponse({ description: 'Свадьбы или сайта нет' })
@Controller('weddings/:weddingId/website')
export class WebsiteController {
  constructor(
    @Inject(WebsiteService) private readonly website: WebsiteService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  @Get()
  @RequirePermission('content.edit')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'getWebsite', summary: 'Черновик сайта и состояние публикации' })
  @ApiOkResponse({ description: 'Сайт', standardSchema: websiteSchema })
  @ApiConflictResponse({ description: 'Дизайн сайта больше не поддерживается' })
  get(@Param('weddingId') weddingId: string): Promise<Website> {
    return this.website.get(weddingId);
  }

  @Post()
  @RequirePermission('wedding.manage')
  @ApiOperation({
    operationId: 'createWebsite',
    summary: 'Создать сайт свадьбы с выбранным дизайном',
  })
  @ApiCreatedResponse({ description: 'Сайт создан', standardSchema: websiteSchema })
  @ApiConflictResponse({ description: 'Сайт у свадьбы уже есть' })
  create(
    @Param('weddingId') weddingId: string,
    @Body({ schema: createWebsiteRequestSchema }) body: CreateWebsiteRequest,
  ): Promise<Website> {
    return this.website.create(weddingId, body.frontendKey);
  }

  @Put('sections/:sectionKey')
  @RequirePermission('content.edit')
  @ApiOperation({
    operationId: 'saveWebsiteSection',
    summary: 'Сохранить раздел: части без языка и тексты всех языков',
  })
  @ApiOkResponse({ description: 'Сохранено', standardSchema: websiteSectionSchema })
  @ApiBadRequestResponse({ description: 'Не по схеме дизайна: лишние поля, лимиты, форматы' })
  @ApiConflictResponse({ description: 'Раздел только что изменил другой участник' })
  saveSection(
    @Param('weddingId') weddingId: string,
    @Param('sectionKey') sectionKey: string,
    @Body({ schema: saveSectionRequestSchema }) body: SaveSectionRequest,
  ): Promise<WebsiteSection> {
    if (!SECTION_KEY.test(sectionKey)) throw new NotFoundException();
    return this.website.saveSection(weddingId, sectionKey, body);
  }

  @Post('media')
  @RequirePermission('content.edit')
  @ApiOperation({
    operationId: 'uploadWebsiteMedia',
    summary: 'Загрузить фото наполнения: тело запроса — сам файл',
  })
  @ApiConsumes(...UPLOAD_CONTENT_TYPES)
  @ApiBody({ schema: { type: 'string', format: 'binary' } })
  @ApiCreatedResponse({ description: 'Фото загружено', standardSchema: contentMediaSchema })
  @ApiConflictResponse({ description: 'Достигнут предел фото или места' })
  @ApiPayloadTooLargeResponse({ description: `Файл больше ${UPLOAD_MAX_BYTES / 1024 ** 2} МиБ` })
  @ApiUnprocessableEntityResponse({ description: 'Не JPEG, PNG или WebP, либо слишком большое' })
  async uploadMedia(
    @Param('weddingId') weddingId: string,
    @Req() request: IncomingMessage,
  ): Promise<ContentMedia> {
    return this.website.uploadMedia(weddingId, await readBody(request, UPLOAD_MAX_BYTES));
  }

  @Get('media/:assetId/:variant')
  @RequirePermission('content.edit')
  @Header('Cache-Control', 'private, max-age=86400')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({ operationId: 'getWebsiteMedia', summary: 'Превью фото наполнения' })
  @ApiOkResponse({ description: 'Файл WebP' })
  async media(
    @Param('weddingId') weddingId: string,
    @Param('assetId', IdPipe) assetId: string,
    @Param('variant') variant: string,
  ): Promise<StreamableFile> {
    const parsed = contentMediaVariantSchema.safeParse(variant);
    if (!parsed.success || !(await this.website.isContentMedia(weddingId, assetId))) {
      throw new NotFoundException();
    }
    const file = await this.storage.get(variantKey(weddingId, assetId.toLowerCase(), parsed.data));
    if (!file) throw new NotFoundException();
    return new StreamableFile(file, { type: 'image/webp' });
  }

  @Post('preview-key')
  @HttpCode(200)
  @RequirePermission('content.edit')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'createWebsitePreviewKey',
    summary: 'Ключ предпросмотра черновика на сайте, на 15 минут',
  })
  @ApiOkResponse({ description: 'Ключ и адрес предпросмотра', standardSchema: previewKeySchema })
  previewKey(@Param('weddingId') weddingId: string): Promise<PreviewKey> {
    return this.website.previewKey(weddingId);
  }

  @Post('publish')
  @HttpCode(200)
  @RequirePermission('site.publish')
  @ApiOperation({ operationId: 'publishWebsite', summary: 'Опубликовать черновик снимком' })
  @ApiOkResponse({ description: 'Опубликовано', standardSchema: websiteSchema })
  @ApiUnprocessableEntityResponse({
    description: 'Не всё заполнено: список «раздел · блок · поле · язык»',
    standardSchema: publishRejectedSchema,
  })
  publish(@Param('weddingId') weddingId: string, @Req() request: HttpRequest): Promise<Website> {
    // маршрут закрыт сессией: пользователь есть всегда
    return this.website.publish(weddingId, request.user!.id);
  }

  @Post('unpublish')
  @HttpCode(200)
  @RequirePermission('site.publish')
  @ApiOperation({
    operationId: 'unpublishWebsite',
    summary: 'Снять с публикации: сайт покажет «скоро откроется»',
  })
  @ApiOkResponse({ description: 'Снято с публикации', standardSchema: websiteSchema })
  unpublish(@Param('weddingId') weddingId: string): Promise<Website> {
    return this.website.unpublish(weddingId);
  }
}
