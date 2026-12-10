import {
  Controller,
  Get,
  Header,
  Headers,
  Inject,
  NotFoundException,
  Param,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import {
  contentMediaVariantSchema,
  PREVIEW_KEY_HEADER,
  siteContentResponseSchema,
  type SiteContentResponse,
} from '@wedding/contracts';
import { IdPipe } from '../../shared/id.pipe.js';
import { Public } from '../auth/public.decorator.js';
import { SiteViewService } from './site-view.service.js';

const previewHeader = (required: boolean) =>
  ApiHeader({
    name: PREVIEW_KEY_HEADER,
    description: 'Ключ предпросмотра из админки (15 минут)',
    required,
  });

interface HeaderResponse {
  setHeader(name: string, value: string): void;
}

// Маршруты для сервера сайта свадьбы (ADR-04 плана site-content). Без входа: опубликованное
// и так видно гостям, черновик — только по ключу предпросмотра. Свадьба в адресе — настройка
// сайта WEDDING_ID; параметр не weddingId, иначе маршрут проверялся бы как маршрут свадьбы.
@ApiTags('site')
@Public()
@UseGuards(ThrottlerGuard)
@ApiNotFoundResponse({ description: 'Нет, не опубликовано или ключ не подошёл: ответ одинаковый' })
@ApiTooManyRequestsResponse({ description: 'Слишком много запросов' })
@Controller('site/:siteWeddingId')
export class SitePublicController {
  constructor(@Inject(SiteViewService) private readonly view: SiteViewService) {}

  @Get('content')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'getSiteContent',
    summary: 'Опубликованное наполнение сайта и дата свадьбы',
  })
  @ApiOkResponse({ description: 'Наполнение по языкам', standardSchema: siteContentResponseSchema })
  content(@Param('siteWeddingId', IdPipe) weddingId: string): Promise<SiteContentResponse> {
    return this.view.published(weddingId);
  }

  @Get('preview')
  @Header('Cache-Control', 'no-store')
  @previewHeader(true)
  @ApiOperation({ operationId: 'getSitePreview', summary: 'Черновик наполнения по ключу' })
  @ApiOkResponse({ description: 'Черновик по языкам', standardSchema: siteContentResponseSchema })
  preview(
    @Param('siteWeddingId', IdPipe) weddingId: string,
    @Headers(PREVIEW_KEY_HEADER) key?: string,
  ): Promise<SiteContentResponse> {
    return this.view.preview(weddingId, key);
  }

  @Get('media/:assetId/:variant')
  @Header('X-Content-Type-Options', 'nosniff')
  @previewHeader(false)
  @ApiOperation({
    operationId: 'getSiteMedia',
    summary: 'Фото наполнения: только из опубликованного (или черновика по ключу)',
  })
  @ApiOkResponse({ description: 'Файл WebP' })
  async media(
    @Param('siteWeddingId', IdPipe) weddingId: string,
    @Param('assetId', IdPipe) assetId: string,
    @Param('variant') variant: string,
    @Res({ passthrough: true }) response: HeaderResponse,
    @Headers(PREVIEW_KEY_HEADER) key?: string,
  ): Promise<StreamableFile> {
    const parsed = contentMediaVariantSchema.safeParse(variant);
    if (!parsed.success) throw new NotFoundException();
    const file = await this.view.media(weddingId, assetId, parsed.data, key);
    // файл по id не меняется; черновик в кэш не попадает
    response.setHeader(
      'Cache-Control',
      key === undefined ? 'public, max-age=86400' : 'private, no-store',
    );
    return new StreamableFile(file, { type: 'image/webp' });
  }
}
