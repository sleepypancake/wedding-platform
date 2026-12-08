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
  Req,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  accountLinkSchema,
  addMemberRequestSchema,
  addMemberResponseSchema,
  updateMemberRequestSchema,
  weddingMemberSchema,
  type AccountLink,
  type AddMemberRequest,
  type AddMemberResponse,
  type UpdateMemberRequest,
  type WeddingMember,
} from '@wedding/contracts';
import { z } from 'zod';
import { IdPipe } from '../../shared/id.pipe.js';
import { RequirePermission } from '../access/require-permission.decorator.js';
import { can } from '../access/role-permissions.js';
import type { HttpRequest } from '../auth/auth-user.js';
import { MembersService } from './members.service.js';

@ApiTags('members')
@ApiUnauthorizedResponse({ description: 'Нет действующей сессии' })
@ApiForbiddenResponse({ description: 'Нет права или запрос с чужого источника' })
@ApiNotFoundResponse({ description: 'Свадьбы или участника нет' })
@Controller('weddings/:weddingId/members')
export class MembersController {
  constructor(@Inject(MembersService) private readonly members: MembersService) {}

  @Get()
  @RequirePermission('members.manage')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'listMembers', summary: 'Участники свадьбы' })
  @ApiOkResponse({ description: 'Участники', standardSchema: z.array(weddingMemberSchema) })
  list(@Param('weddingId') weddingId: string): Promise<WeddingMember[]> {
    return this.members.list(weddingId);
  }

  @Post()
  @RequirePermission('members.invite')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'addMember', summary: 'Добавить участника по email' })
  @ApiCreatedResponse({ description: 'Добавлен', standardSchema: addMemberResponseSchema })
  @ApiConflictResponse({ description: 'Уже участвует' })
  add(
    @Param('weddingId') weddingId: string,
    @Body({ schema: addMemberRequestSchema }) body: AddMemberRequest,
  ): Promise<AddMemberResponse> {
    return this.members.add(weddingId, body);
  }

  @Patch(':memberId')
  @RequirePermission('members.invite')
  @ApiOperation({ operationId: 'updateMember', summary: 'Сменить роль участника' })
  @ApiOkResponse({ description: 'Изменено', standardSchema: weddingMemberSchema })
  updateRole(
    @Param('weddingId') weddingId: string,
    @Param('memberId', IdPipe) memberId: string,
    @Body({ schema: updateMemberRequestSchema }) body: UpdateMemberRequest,
  ): Promise<WeddingMember> {
    return this.members.updateRole(weddingId, memberId, body);
  }

  @Post(':memberId/link')
  @RequirePermission('members.invite')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'createMemberLink',
    summary: 'Новая ссылка для задания или сброса пароля',
  })
  @ApiCreatedResponse({ description: 'Ссылка выдана', standardSchema: accountLinkSchema })
  @ApiConflictResponse({ description: 'Администратору платформы ссылки не выдаются' })
  createLink(
    @Param('weddingId') weddingId: string,
    @Param('memberId', IdPipe) memberId: string,
  ): Promise<AccountLink> {
    return this.members.createLink(weddingId, memberId);
  }

  @Delete(':memberId')
  @HttpCode(204)
  @RequirePermission('members.manage')
  @ApiOperation({
    operationId: 'removeMember',
    summary: 'Убрать участника; пара — только организатора',
  })
  @ApiNoContentResponse({ description: 'Участник удалён' })
  @ApiConflictResponse({ description: 'Участник изменился во время удаления' })
  remove(
    @Param('weddingId') weddingId: string,
    @Param('memberId', IdPipe) memberId: string,
    @Req() { weddingRole }: HttpRequest,
  ): Promise<void> {
    const canRemoveAnyone = weddingRole !== undefined && can(weddingRole, 'members.invite');

    return this.members.remove(weddingId, memberId, canRemoveAnyone);
  }
}
