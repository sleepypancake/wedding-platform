import { Body, Controller, Get, Header, Inject, Param, Patch, Post, Put } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  createWeddingRequestSchema,
  updateWeddingLanguagesRequestSchema,
  updateWeddingManagementRequestSchema,
  updateWeddingRequestSchema,
  weddingSchema,
  type CreateWeddingRequest,
  type UpdateWeddingLanguagesRequest,
  type UpdateWeddingManagementRequest,
  type UpdateWeddingRequest,
  type Wedding,
} from '@wedding/contracts';
import { PlatformAdminOnly } from '../access/platform-admin.decorator.js';
import { RequirePermission } from '../access/require-permission.decorator.js';
import { WeddingsService } from './weddings.service.js';

@ApiTags('weddings')
@ApiUnauthorizedResponse({ description: 'Нет действующей сессии' })
@ApiForbiddenResponse({ description: 'Нет права или запрос с чужого источника' })
@Controller('weddings')
export class WeddingsController {
  constructor(@Inject(WeddingsService) private readonly weddings: WeddingsService) {}

  @Post()
  @PlatformAdminOnly()
  @ApiOperation({ operationId: 'createWedding', summary: 'Создать свадьбу' })
  @ApiCreatedResponse({ description: 'Свадьба создана', standardSchema: weddingSchema })
  @ApiConflictResponse({ description: 'Адрес (slug) занят' })
  create(@Body({ schema: createWeddingRequestSchema }) body: CreateWeddingRequest) {
    return this.weddings.create(body);
  }

  @Get(':weddingId')
  @RequirePermission('wedding.view')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'getWedding', summary: 'Свадьба и её настройки' })
  @ApiOkResponse({ description: 'Свадьба', standardSchema: weddingSchema })
  @ApiNotFoundResponse({ description: 'Свадьбы нет или она чужая' })
  get(@Param('weddingId') weddingId: string): Promise<Wedding> {
    return this.weddings.get(weddingId);
  }

  @Patch(':weddingId')
  @RequirePermission('settings.edit')
  @ApiOperation({
    operationId: 'updateWedding',
    summary: 'Название, дата, часовой пояс и срок ответа гостей',
  })
  @ApiOkResponse({ description: 'Изменено', standardSchema: weddingSchema })
  @ApiNotFoundResponse({ description: 'Свадьбы нет или она чужая' })
  update(
    @Param('weddingId') weddingId: string,
    @Body({ schema: updateWeddingRequestSchema }) body: UpdateWeddingRequest,
  ): Promise<Wedding> {
    return this.weddings.update(weddingId, body);
  }

  @Patch(':weddingId/management')
  @RequirePermission('wedding.manage')
  @ApiOperation({
    operationId: 'updateWeddingManagement',
    summary: 'Адрес (slug), статус, адрес сайта и языки',
  })
  @ApiOkResponse({ description: 'Изменено', standardSchema: weddingSchema })
  @ApiNotFoundResponse({ description: 'Свадьбы нет или она чужая' })
  @ApiConflictResponse({
    description: 'Адрес (slug) занят или у свадьбы есть сайт: адрес сайта меняется в «Адресах»',
  })
  updateManagement(
    @Param('weddingId') weddingId: string,
    @Body({ schema: updateWeddingManagementRequestSchema }) body: UpdateWeddingManagementRequest,
  ): Promise<Wedding> {
    return this.weddings.updateManagement(weddingId, body);
  }

  @Put(':weddingId/languages')
  @RequirePermission('settings.edit')
  @ApiOperation({
    operationId: 'updateWeddingLanguages',
    summary: 'Языки сайта: первый — основной; у свадьбы с сайтом — только языки дизайна',
  })
  @ApiOkResponse({ description: 'Изменено', standardSchema: weddingSchema })
  @ApiBadRequestResponse({ description: 'Пустой список, повтор или язык, которого нет у дизайна' })
  @ApiNotFoundResponse({ description: 'Свадьбы нет или она чужая' })
  updateLanguages(
    @Param('weddingId') weddingId: string,
    @Body({ schema: updateWeddingLanguagesRequestSchema }) body: UpdateWeddingLanguagesRequest,
  ): Promise<Wedding> {
    return this.weddings.updateLanguages(weddingId, body.languages);
  }
}
