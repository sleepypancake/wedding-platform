import { Body, Controller, Get, Header, HttpCode, Inject, Param, Put } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  householdResponseSchema,
  rsvpHistorySchema,
  submitRsvpRequestSchema,
  type HouseholdResponse,
  type RsvpHistory,
  type SubmitRsvpRequest,
} from '@wedding/contracts';
import { IdPipe } from '../../shared/id.pipe.js';
import { RequirePermission } from '../access/require-permission.decorator.js';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { RsvpService } from './rsvp.service.js';

// Ответ семьи из админки (ADR-02 rsvp-site) и история его правок (ADR-03 rsvp-site)
@ApiTags('responses')
@ApiUnauthorizedResponse({ description: 'Нет действующей сессии' })
@ApiForbiddenResponse({ description: 'Нет права или запрос с чужого источника' })
@ApiNotFoundResponse({ description: 'Свадьбы или приглашения нет' })
@Controller('weddings/:weddingId/invitations/:invitationId/rsvp')
export class RsvpAdminController {
  constructor(@Inject(RsvpService) private readonly rsvp: RsvpService) {}

  @Put()
  @HttpCode(200)
  @RequirePermission('guests.edit')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'submitRsvpAsMember',
    summary: 'Ответить за семью: срок ответа не проверяется, обязательные вопросы не нужны',
  })
  @ApiOkResponse({ description: 'Ответ семьи', standardSchema: householdResponseSchema })
  @ApiBadRequestResponse({ description: 'Ответ неполный или не подходит к анкете' })
  @ApiConflictResponse({ description: 'Приглашение отозвано или состав изменился' })
  submit(
    @Param('weddingId') weddingId: string,
    @Param('invitationId', IdPipe) invitationId: string,
    @CurrentUser() user: AuthUser,
    @Body({ schema: submitRsvpRequestSchema }) body: SubmitRsvpRequest,
  ): Promise<HouseholdResponse> {
    return this.rsvp.submitAsMember(weddingId, invitationId, user.id, body);
  }

  @Get('history')
  @RequirePermission('guests.view')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'getRsvpHistory',
    summary: 'История правок ответа семьи: версии от новых к старым',
  })
  @ApiOkResponse({ description: 'Версии ответа', standardSchema: rsvpHistorySchema })
  history(
    @Param('weddingId') weddingId: string,
    @Param('invitationId', IdPipe) invitationId: string,
  ): Promise<RsvpHistory> {
    return this.rsvp.history(weddingId, invitationId);
  }
}
