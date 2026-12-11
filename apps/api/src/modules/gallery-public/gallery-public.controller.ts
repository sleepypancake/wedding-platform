import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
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
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import {
  ALBUM_ACCESS_HEADER,
  SITE_WEDDING_HEADER,
  publicAlbumPhotosSchema,
  publicGallerySchema,
  unlockAlbumRequestSchema,
  unlockAlbumResponseSchema,
  type PublicAlbumPhotos,
  type PublicGallery,
  type UnlockAlbumRequest,
  type UnlockAlbumResponse,
} from '@wedding/contracts';
import { IdPipe } from '../../shared/id.pipe.js';
import { Public } from '../auth/public.decorator.js';
import { GuestTokens, siteWeddingHeader } from '../rsvp/guest-tokens.js';
import { UNLOCK_THROTTLE_NAME } from './gallery-throttle.js';
import { GalleryViewService } from './gallery-view.service.js';

const invitationHeader = ApiHeader({
  name: 'Authorization',
  description: 'Bearer <токен приглашения>: нужен для альбомов «только по приглашению»',
  required: false,
});
const accessHeader = ApiHeader({
  name: ALBUM_ACCESS_HEADER,
  description: 'Отметка доступа к альбому с паролем, полученная из unlock',
  required: false,
});

// Просмотр альбомов гостем (ADR-03). Маршруты открыты, доступ решает сервер при каждом запросе.
// Их вызывает сервер сайта свадьбы, а не браузер гостя; видимость альбома, пароль и приглашение
// проверяются здесь, а не в сайте.
@ApiTags('gallery-public')
@Public()
@UseGuards(ThrottlerGuard)
// строгий лимит только у ввода пароля
@SkipThrottle({ [UNLOCK_THROTTLE_NAME]: true })
@ApiNotFoundResponse({ description: 'Нет, закрыт или неверный пароль: ответ всегда одинаковый' })
@ApiTooManyRequestsResponse({ description: 'Слишком много запросов' })
@Controller()
export class GalleryPublicController {
  constructor(
    @Inject(GalleryViewService) private readonly view: GalleryViewService,
    @Inject(GuestTokens) private readonly tokens: GuestTokens,
  ) {}

  // свадьба в адресе — только настройка сайта (WEDDING_ID); название параметра не weddingId:
  // маршруты свадьбы с таким именем проверяются на право доступа
  @Get('public/weddings/:siteWeddingId/gallery')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'getPublicGallery',
    summary: 'Открытые альбомы свадьбы (для сайта)',
  })
  @ApiOkResponse({ description: 'Альбомы', standardSchema: publicGallerySchema })
  publicGallery(@Param('siteWeddingId', IdPipe) weddingId: string): Promise<PublicGallery> {
    return this.view.publicGallery(weddingId);
  }

  @Post('public/albums/:albumId/unlock')
  @HttpCode(200)
  @SkipThrottle({ [UNLOCK_THROTTLE_NAME]: false })
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'unlockAlbum',
    summary: 'Пароль альбома: правильный даёт отметку доступа на 12 часов',
  })
  @ApiOkResponse({ description: 'Отметка доступа', standardSchema: unlockAlbumResponseSchema })
  unlock(
    @Param('albumId', IdPipe) albumId: string,
    @Body({ schema: unlockAlbumRequestSchema }) body: UnlockAlbumRequest,
  ): Promise<UnlockAlbumResponse> {
    return this.view.unlock(albumId, body.password);
  }

  @Get('guest/gallery')
  @Header('Cache-Control', 'no-store')
  @ApiHeader({
    name: 'Authorization',
    description: 'Bearer <токен приглашения>',
    required: true,
  })
  @ApiOperation({
    operationId: 'getGuestGallery',
    summary: 'Альбомы для гостя с приглашением: открытые и «только по приглашению»',
  })
  @ApiOkResponse({ description: 'Альбомы', standardSchema: publicGallerySchema })
  @siteWeddingHeader
  async guestGallery(
    @Headers('authorization') authorization?: string,
    @Headers(SITE_WEDDING_HEADER) siteWedding?: string,
  ): Promise<PublicGallery> {
    const token = await this.tokens.token(authorization, siteWedding);
    if (!token) throw new NotFoundException();

    return this.view.guestGallery(token);
  }

  @Get('gallery/albums/:albumId/photos')
  @Header('Cache-Control', 'no-store')
  @invitationHeader
  @accessHeader
  @ApiOperation({
    operationId: 'getAlbumPhotos',
    summary: 'Одобренные фото альбома с подписанными ссылками, если альбом гостю доступен',
  })
  @ApiOkResponse({ description: 'Альбом и фото', standardSchema: publicAlbumPhotosSchema })
  @siteWeddingHeader
  async photos(
    @Param('albumId', IdPipe) albumId: string,
    @Headers('authorization') authorization?: string,
    @Headers(ALBUM_ACCESS_HEADER) albumAccess?: string,
    @Headers(SITE_WEDDING_HEADER) siteWedding?: string,
  ): Promise<PublicAlbumPhotos> {
    // токен другой свадьбы — как будто приглашения нет
    return this.view.albumPhotos(albumId, {
      invitationToken: await this.tokens.token(authorization, siteWedding),
      albumAccess,
    });
  }
}
