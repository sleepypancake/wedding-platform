import {
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import {
  SITE_WEDDING_HEADER,
  guestUploadSchema,
  guestUploadsSchema,
  UPLOAD_CONTENT_TYPES,
  UPLOAD_MAX_BYTES,
  type GuestUpload,
  type GuestUploads,
} from '@wedding/contracts';
import type { IncomingMessage } from 'node:http';
import { IdPipe } from '../../shared/id.pipe.js';
import { readBody } from '../../shared/read-body.js';
import { Public } from '../auth/public.decorator.js';
import { GuestTokens, siteWeddingHeader } from '../rsvp/guest-tokens.js';
import { GuestUploadsService } from './guest-uploads.service.js';

const tokenHeader = ApiHeader({
  name: 'Authorization',
  description: 'Bearer <токен приглашения>: токен берётся из ссылки гостя',
  required: true,
});

// Фото от гостей (ADR-04). Маршруты открыты, доступ — по токену приглашения; их вызывает сервер
// сайта свадьбы, а не браузер гостя.
@ApiTags('guest')
@Public()
@UseGuards(ThrottlerGuard)
@tokenHeader
@ApiNotFoundResponse({ description: 'Ссылка недействительна или фото чужое' })
@ApiTooManyRequestsResponse({ description: 'Слишком много запросов' })
@siteWeddingHeader
@Controller('guest/uploads')
export class GuestUploadsController {
  constructor(
    @Inject(GuestUploadsService) private readonly uploads: GuestUploadsService,
    @Inject(GuestTokens) private readonly tokens: GuestTokens,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'listGuestUploads', summary: 'Свои фото гостя и их статус' })
  @ApiOkResponse({ description: 'Фото и оставшийся предел', standardSchema: guestUploadsSchema })
  async list(
    @Headers('authorization') authorization?: string,
    @Headers(SITE_WEDDING_HEADER) siteWedding?: string,
  ): Promise<GuestUploads> {
    return this.uploads.list(await this.token(authorization, siteWedding));
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'uploadGuestPhoto',
    summary: 'Загрузить фото на проверку: тело запроса — сам файл, один файл на запрос',
  })
  @ApiConsumes(...UPLOAD_CONTENT_TYPES)
  @ApiBody({ schema: { type: 'string', format: 'binary' } })
  @ApiCreatedResponse({ description: 'Фото ждёт проверки', standardSchema: guestUploadSchema })
  @ApiConflictResponse({ description: 'Загрузка выключена или достигнут предел' })
  @ApiPayloadTooLargeResponse({ description: `Файл больше ${UPLOAD_MAX_BYTES / 1024 ** 2} МиБ` })
  @ApiUnprocessableEntityResponse({ description: 'Не JPEG, PNG или WebP, либо слишком большое' })
  async upload(
    @Req() request: IncomingMessage,
    @Headers('authorization') authorization?: string,
    @Headers(SITE_WEDDING_HEADER) siteWedding?: string,
  ): Promise<GuestUpload> {
    const token = await this.token(authorization, siteWedding);
    const context = await this.uploads.prepare(token);

    return this.uploads.upload(token, context, await readBody(request, UPLOAD_MAX_BYTES));
  }

  @Delete(':photoId')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteGuestUpload', summary: 'Удалить своё фото' })
  @ApiNoContentResponse({ description: 'Удалено' })
  async remove(
    @Param('photoId', IdPipe) photoId: string,
    @Headers('authorization') authorization?: string,
    @Headers(SITE_WEDDING_HEADER) siteWedding?: string,
  ): Promise<void> {
    return this.uploads.remove(await this.token(authorization, siteWedding), photoId);
  }

  private async token(
    authorization: string | undefined,
    siteWedding: string | undefined,
  ): Promise<string> {
    const token = await this.tokens.token(authorization, siteWedding);
    if (!token) throw new NotFoundException();
    return token;
  }
}
