import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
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
  createInvitationsRequestSchema,
  invitationLinkSchema,
  invitationLinksItemSchema,
  invitationSchema,
  updateInvitationRequestSchema,
  type CreateInvitationsRequest,
  type Invitation,
  type InvitationLink,
  type InvitationLinksItem,
  type UpdateInvitationRequest,
} from '@wedding/contracts';
import { z } from 'zod';
import { IdPipe } from '../../shared/id.pipe.js';
import { RequirePermission } from '../access/require-permission.decorator.js';
import { InvitationsService } from './invitations.service.js';

@ApiTags('invitations')
@ApiUnauthorizedResponse({ description: 'Нет действующей сессии' })
@ApiForbiddenResponse({ description: 'Нет права или запрос с чужого источника' })
@ApiNotFoundResponse({ description: 'Свадьбы, семьи или приглашения нет' })
@RequirePermission('invitations.manage')
@Controller('weddings/:weddingId/invitations')
export class InvitationsController {
  constructor(@Inject(InvitationsService) private readonly invitations: InvitationsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'listInvitations', summary: 'Приглашения свадьбы' })
  @ApiOkResponse({ description: 'Приглашения', standardSchema: z.array(invitationSchema) })
  list(@Param('weddingId') weddingId: string): Promise<Invitation[]> {
    return this.invitations.list(weddingId);
  }

  @Post()
  @ApiOperation({
    operationId: 'createInvitations',
    summary: 'Создать приглашение семье или сразу всем семьям без приглашения',
  })
  @ApiCreatedResponse({
    description: 'Созданные приглашения',
    standardSchema: z.array(invitationSchema),
  })
  @ApiConflictResponse({ description: 'У семьи уже есть приглашение или в ней нет гостей' })
  create(
    @Param('weddingId') weddingId: string,
    @Body({ schema: createInvitationsRequestSchema }) body: CreateInvitationsRequest,
  ): Promise<Invitation[]> {
    return this.invitations.create(weddingId, body);
  }

  @Get('links')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'listInvitationLinks',
    summary: 'Ссылки всех действующих приглашений',
  })
  @ApiOkResponse({ description: 'Ссылки', standardSchema: z.array(invitationLinksItemSchema) })
  @ApiConflictResponse({ description: 'Не задан адрес сайта или ссылку показать нельзя' })
  links(@Param('weddingId') weddingId: string): Promise<InvitationLinksItem[]> {
    return this.invitations.links(weddingId);
  }

  @Get(':invitationId/link')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'getInvitationLink', summary: 'Ссылка приглашения' })
  @ApiOkResponse({ description: 'Ссылка', standardSchema: invitationLinkSchema })
  @ApiConflictResponse({
    description: 'Приглашение отозвано, не задан адрес сайта или ссылку показать нельзя',
  })
  link(
    @Param('weddingId') weddingId: string,
    @Param('invitationId', IdPipe) invitationId: string,
  ): Promise<InvitationLink> {
    return this.invitations.link(weddingId, invitationId);
  }

  @Post(':invitationId/rotate')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'rotateInvitation',
    summary: 'Новая ссылка: старая перестаёт работать, ответ остаётся',
  })
  @ApiOkResponse({ description: 'Приглашение', standardSchema: invitationSchema })
  @ApiConflictResponse({ description: 'Приглашение отозвано' })
  rotate(
    @Param('weddingId') weddingId: string,
    @Param('invitationId', IdPipe) invitationId: string,
  ): Promise<Invitation> {
    return this.invitations.rotate(weddingId, invitationId);
  }

  @Post(':invitationId/revoke')
  @HttpCode(200)
  @ApiOperation({ operationId: 'revokeInvitation', summary: 'Отозвать приглашение' })
  @ApiOkResponse({ description: 'Приглашение', standardSchema: invitationSchema })
  revoke(
    @Param('weddingId') weddingId: string,
    @Param('invitationId', IdPipe) invitationId: string,
  ): Promise<Invitation> {
    return this.invitations.revoke(weddingId, invitationId);
  }

  @Post(':invitationId/restore')
  @HttpCode(200)
  @ApiOperation({ operationId: 'restoreInvitation', summary: 'Восстановить отозванное' })
  @ApiOkResponse({ description: 'Приглашение', standardSchema: invitationSchema })
  @ApiConflictResponse({ description: 'У семьи уже есть действующее приглашение' })
  restore(
    @Param('weddingId') weddingId: string,
    @Param('invitationId', IdPipe) invitationId: string,
  ): Promise<Invitation> {
    return this.invitations.restore(weddingId, invitationId);
  }

  @Post(':invitationId/mark-sent')
  @HttpCode(200)
  @ApiOperation({ operationId: 'markInvitationSent', summary: 'Отметить «отправлено»' })
  @ApiOkResponse({ description: 'Приглашение', standardSchema: invitationSchema })
  @ApiConflictResponse({ description: 'Приглашение отозвано' })
  markSent(
    @Param('weddingId') weddingId: string,
    @Param('invitationId', IdPipe) invitationId: string,
  ): Promise<Invitation> {
    return this.invitations.markSent(weddingId, invitationId);
  }

  @Patch(':invitationId')
  @ApiOperation({ operationId: 'updateInvitation', summary: 'Состав приглашения и срок ссылки' })
  @ApiOkResponse({ description: 'Приглашение', standardSchema: invitationSchema })
  @ApiBadRequestResponse({ description: 'Гость не из этой семьи' })
  @ApiConflictResponse({ description: 'Приглашение отозвано' })
  update(
    @Param('weddingId') weddingId: string,
    @Param('invitationId', IdPipe) invitationId: string,
    @Body({ schema: updateInvitationRequestSchema }) body: UpdateInvitationRequest,
  ): Promise<Invitation> {
    return this.invitations.update(weddingId, invitationId, body);
  }
}
