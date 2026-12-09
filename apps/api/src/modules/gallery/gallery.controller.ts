import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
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
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import {
  albumSchema,
  createAlbumRequestSchema,
  moderationStatusSchema,
  photoListQuerySchema,
  photoSchema,
  reorderAlbumsRequestSchema,
  updateAlbumRequestSchema,
  updatePhotoRequestSchema,
  updateWeddingModuleRequestSchema,
  UPLOAD_CONTENT_TYPES,
  UPLOAD_MAX_BYTES,
  weddingModuleSchema,
  type Album,
  type CreateAlbumRequest,
  type Photo,
  type PhotoListQuery,
  type ReorderAlbumsRequest,
  type UpdateAlbumRequest,
  type UpdatePhotoRequest,
  type UpdateWeddingModuleRequest,
  type WeddingModule,
} from '@wedding/contracts';
import type { IncomingMessage } from 'node:http';
import { z } from 'zod';
import { IdPipe } from '../../shared/id.pipe.js';
import { readBody } from '../../shared/read-body.js';
import { RequirePermission } from '../access/require-permission.decorator.js';
import { can } from '../access/role-permissions.js';
import type { HttpRequest } from '../auth/auth-user.js';
import { AlbumsService } from './albums.service.js';
import { GalleryModules, parseModuleKey } from './gallery-modules.js';
import { PhotosService } from './photos.service.js';

// Альбомы и фото для пары и организатора; гостям — modules/gallery-public и guest-uploads
@ApiTags('gallery')
@ApiUnauthorizedResponse({ description: 'Нет действующей сессии' })
@ApiForbiddenResponse({ description: 'Нет права или запрос с чужого источника' })
@ApiNotFoundResponse({ description: 'Свадьбы, альбома или фото нет' })
@Controller('weddings/:weddingId')
export class GalleryController {
  constructor(
    @Inject(AlbumsService) private readonly albums: AlbumsService,
    @Inject(PhotosService) private readonly photos: PhotosService,
    @Inject(GalleryModules) private readonly modules: GalleryModules,
  ) {}

  // ---------- альбомы ----------

  @Get('albums')
  @RequirePermission('gallery.manage')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'listAlbums', summary: 'Альбомы по порядку' })
  @ApiOkResponse({ description: 'Альбомы', standardSchema: z.array(albumSchema) })
  listAlbums(@Param('weddingId') weddingId: string): Promise<Album[]> {
    return this.albums.list(weddingId);
  }

  @Post('albums')
  @RequirePermission('gallery.manage')
  @ApiOperation({ operationId: 'createAlbum', summary: 'Создать альбом' })
  @ApiCreatedResponse({ description: 'Альбом создан', standardSchema: albumSchema })
  @ApiBadRequestResponse({ description: 'Пароль задан не открытому альбому' })
  @ApiConflictResponse({ description: 'Достигнут предел числа альбомов' })
  createAlbum(
    @Param('weddingId') weddingId: string,
    @Body({ schema: createAlbumRequestSchema }) body: CreateAlbumRequest,
  ): Promise<Album> {
    return this.albums.create(weddingId, body);
  }

  @Post('albums/reorder')
  @HttpCode(200)
  @RequirePermission('gallery.manage')
  @ApiOperation({ operationId: 'reorderAlbums', summary: 'Задать порядок альбомов' })
  @ApiOkResponse({ description: 'Альбомы в новом порядке', standardSchema: z.array(albumSchema) })
  @ApiBadRequestResponse({ description: 'Нужен полный список альбомов этой свадьбы' })
  reorderAlbums(
    @Param('weddingId') weddingId: string,
    @Body({ schema: reorderAlbumsRequestSchema }) body: ReorderAlbumsRequest,
  ): Promise<Album[]> {
    return this.albums.reorder(weddingId, body.albumIds);
  }

  @Patch('albums/:albumId')
  @RequirePermission('gallery.manage')
  @ApiOperation({
    operationId: 'updateAlbum',
    summary: 'Название, видимость и пароль альбома',
  })
  @ApiOkResponse({ description: 'Изменено', standardSchema: albumSchema })
  @ApiBadRequestResponse({ description: 'Пароль задан не открытому альбому' })
  updateAlbum(
    @Param('weddingId') weddingId: string,
    @Param('albumId', IdPipe) albumId: string,
    @Body({ schema: updateAlbumRequestSchema }) body: UpdateAlbumRequest,
  ): Promise<Album> {
    return this.albums.update(weddingId, albumId, body);
  }

  @Delete('albums/:albumId')
  @HttpCode(204)
  @RequirePermission('gallery.manage')
  @ApiOperation({ operationId: 'deleteAlbum', summary: 'Удалить альбом вместе с фото' })
  @ApiNoContentResponse({ description: 'Удалено' })
  deleteAlbum(
    @Param('weddingId') weddingId: string,
    @Param('albumId', IdPipe) albumId: string,
  ): Promise<void> {
    return this.albums.remove(weddingId, albumId);
  }

  // ---------- фото ----------

  @Get('albums/:albumId/photos')
  @RequirePermission('gallery.manage')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'listAlbumPhotos', summary: 'Фото альбома, все статусы' })
  @ApiOkResponse({ description: 'Фото', standardSchema: z.array(photoSchema) })
  listAlbumPhotos(
    @Param('weddingId') weddingId: string,
    @Param('albumId', IdPipe) albumId: string,
  ): Promise<Photo[]> {
    return this.photos.listAlbum(weddingId, albumId);
  }

  @Post('albums/:albumId/photos')
  @RequirePermission('gallery.manage')
  @ApiOperation({
    operationId: 'uploadPhoto',
    summary: 'Загрузить фото: тело запроса — сам файл, один файл на запрос',
  })
  @ApiConsumes(...UPLOAD_CONTENT_TYPES)
  @ApiBody({ schema: { type: 'string', format: 'binary' } })
  @ApiCreatedResponse({ description: 'Фото загружено', standardSchema: photoSchema })
  @ApiConflictResponse({ description: 'Галерея выключена или достигнут предел свадьбы' })
  @ApiPayloadTooLargeResponse({ description: `Файл больше ${UPLOAD_MAX_BYTES / 1024 ** 2} МиБ` })
  @ApiUnprocessableEntityResponse({ description: 'Не JPEG, PNG или WebP, либо слишком большое' })
  async uploadPhoto(
    @Param('weddingId') weddingId: string,
    @Param('albumId', IdPipe) albumId: string,
    @Req() request: IncomingMessage,
  ): Promise<Photo> {
    await this.photos.assertCanUpload(weddingId, albumId);

    return this.photos.upload(weddingId, albumId, await readBody(request, UPLOAD_MAX_BYTES));
  }

  @Get('photos')
  @RequirePermission('gallery.manage')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'listPhotos',
    summary: 'Фото всех альбомов; с status=PENDING — очередь проверки',
  })
  @ApiQuery({ name: 'status', required: false, enum: moderationStatusSchema.options })
  @ApiOkResponse({ description: 'Фото', standardSchema: z.array(photoSchema) })
  listPhotos(
    @Param('weddingId') weddingId: string,
    @Query({ schema: photoListQuerySchema }) query: PhotoListQuery,
  ): Promise<Photo[]> {
    return this.photos.list(weddingId, query.status);
  }

  @Patch('photos/:photoId')
  @RequirePermission('gallery.manage')
  @ApiOperation({
    operationId: 'updatePhoto',
    summary: 'Одобрить, отклонить или перенести фото в другой альбом',
  })
  @ApiOkResponse({ description: 'Изменено', standardSchema: photoSchema })
  updatePhoto(
    @Param('weddingId') weddingId: string,
    @Param('photoId', IdPipe) photoId: string,
    @Body({ schema: updatePhotoRequestSchema }) body: UpdatePhotoRequest,
  ): Promise<Photo> {
    return this.photos.update(weddingId, photoId, body);
  }

  @Delete('photos/:photoId')
  @HttpCode(204)
  @RequirePermission('gallery.manage')
  @ApiOperation({ operationId: 'deletePhoto', summary: 'Удалить фото' })
  @ApiNoContentResponse({ description: 'Удалено' })
  deletePhoto(
    @Param('weddingId') weddingId: string,
    @Param('photoId', IdPipe) photoId: string,
  ): Promise<void> {
    return this.photos.remove(weddingId, photoId);
  }

  @Get('photos/:photoId/original')
  @RequirePermission('gallery.manage')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({ operationId: 'downloadPhotoOriginal', summary: 'Скачать оригинал фото' })
  @ApiOkResponse({ description: 'Файл как был загружен' })
  async original(
    @Param('weddingId') weddingId: string,
    @Param('photoId', IdPipe) photoId: string,
  ): Promise<StreamableFile> {
    const { bytes, mimeType, filename } = await this.photos.original(weddingId, photoId);

    return new StreamableFile(bytes, {
      type: mimeType,
      disposition: `attachment; filename="${filename}"`,
    });
  }

  // ---------- модули ----------

  @Get('modules/:moduleKey')
  @RequirePermission('wedding.view')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'getWeddingModule', summary: 'Модуль галереи или фото от гостей' })
  @ApiOkResponse({ description: 'Модуль', standardSchema: weddingModuleSchema })
  getModule(
    @Param('weddingId') weddingId: string,
    @Param('moduleKey') moduleKey: string,
  ): Promise<WeddingModule> {
    return this.modules.view(weddingId, parseModuleKey(moduleKey));
  }

  @Put('modules/:moduleKey')
  @RequirePermission('gallery.manage')
  @ApiOperation({
    operationId: 'updateWeddingModule',
    summary: 'Включить модуль (администратор платформы) или выбрать альбом для фото гостей',
  })
  @ApiOkResponse({ description: 'Модуль', standardSchema: weddingModuleSchema })
  @ApiBadRequestResponse({ description: 'Альбома нет в этой свадьбе или у модуля нет настроек' })
  updateModule(
    @Req() request: HttpRequest,
    @Param('weddingId') weddingId: string,
    @Param('moduleKey') moduleKey: string,
    @Body({ schema: updateWeddingModuleRequestSchema }) body: UpdateWeddingModuleRequest,
  ): Promise<WeddingModule> {
    const canToggle =
      request.weddingRole !== undefined && can(request.weddingRole, 'wedding.manage');

    return this.modules.update(weddingId, parseModuleKey(moduleKey), body, canToggle);
  }
}
