import { Body, Controller, Header, HttpCode, Inject, Param, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  guestImportApplyRequestSchema,
  guestImportPreviewRequestSchema,
  guestImportReportSchema,
  guestImportResultSchema,
  type GuestImportApplyRequest,
  type GuestImportPreviewRequest,
  type GuestImportReport,
  type GuestImportResult,
} from '@wedding/contracts';
import { RequirePermission } from '../access/require-permission.decorator.js';
import { GuestImportService } from './guest-import.service.js';

@ApiTags('guests')
@ApiUnauthorizedResponse({ description: 'Нет действующей сессии' })
@ApiForbiddenResponse({ description: 'Нет права или запрос с чужого источника' })
@ApiNotFoundResponse({ description: 'Свадьбы нет' })
@ApiBadRequestResponse({ description: 'Строки не прошли проверку формы' })
@Controller('weddings/:weddingId/guests/import')
export class GuestImportController {
  constructor(@Inject(GuestImportService) private readonly guestImport: GuestImportService) {}

  @Post('preview')
  @HttpCode(200)
  @RequirePermission('guests.edit')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'previewGuestImport',
    summary: 'Проверить строки импорта: что добавится, что повтор, что с ошибкой. Ничего не пишет',
  })
  @ApiOkResponse({ description: 'Отчёт', standardSchema: guestImportReportSchema })
  preview(
    @Param('weddingId') weddingId: string,
    @Body({ schema: guestImportPreviewRequestSchema }) body: GuestImportPreviewRequest,
  ): Promise<GuestImportReport> {
    return this.guestImport.preview(weddingId, body);
  }

  @Post()
  @HttpCode(200)
  @RequirePermission('guests.edit')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'applyGuestImport',
    summary:
      'Добавить гостей из строк импорта. Всё проверяется заново; если добавится не то, что показал предпросмотр, ничего не записывается',
  })
  @ApiOkResponse({ description: 'Результат и отчёт', standardSchema: guestImportResultSchema })
  apply(
    @Param('weddingId') weddingId: string,
    @Body({ schema: guestImportApplyRequestSchema }) body: GuestImportApplyRequest,
  ): Promise<GuestImportResult> {
    return this.guestImport.apply(weddingId, body);
  }
}
