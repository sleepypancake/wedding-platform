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
  createGuestRequestSchema,
  createHouseholdRequestSchema,
  guestSchema,
  householdSchema,
  updateGuestRequestSchema,
  updateHouseholdRequestSchema,
  type CreateGuestRequest,
  type CreateHouseholdRequest,
  type Guest,
  type Household,
  type UpdateGuestRequest,
  type UpdateHouseholdRequest,
} from '@wedding/contracts';
import { z } from 'zod';
import { IdPipe } from '../../shared/id.pipe.js';
import { RequirePermission } from '../access/require-permission.decorator.js';
import { GuestsService } from './guests.service.js';

@ApiTags('guests')
@ApiUnauthorizedResponse({ description: 'Нет действующей сессии' })
@ApiForbiddenResponse({ description: 'Нет права или запрос с чужого источника' })
@ApiNotFoundResponse({ description: 'Свадьбы, семьи или гостя нет' })
@Controller('weddings/:weddingId')
export class GuestsController {
  constructor(@Inject(GuestsService) private readonly guests: GuestsService) {}

  @Get('households')
  @RequirePermission('guests.view')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'listHouseholds', summary: 'Семьи с гостями' })
  @ApiOkResponse({ description: 'Семьи', standardSchema: z.array(householdSchema) })
  list(@Param('weddingId') weddingId: string): Promise<Household[]> {
    return this.guests.list(weddingId);
  }

  @Post('households')
  @RequirePermission('guests.edit')
  @ApiOperation({
    operationId: 'createHousehold',
    summary: 'Добавить семью, можно сразу с гостями',
  })
  @ApiCreatedResponse({ description: 'Семья добавлена', standardSchema: householdSchema })
  @ApiConflictResponse({ description: 'Достигнут предел списка' })
  createHousehold(
    @Param('weddingId') weddingId: string,
    @Body({ schema: createHouseholdRequestSchema }) body: CreateHouseholdRequest,
  ): Promise<Household> {
    return this.guests.createHousehold(weddingId, body);
  }

  @Patch('households/:householdId')
  @RequirePermission('guests.edit')
  @ApiOperation({ operationId: 'updateHousehold', summary: 'Изменить семью' })
  @ApiOkResponse({ description: 'Изменено', standardSchema: householdSchema })
  updateHousehold(
    @Param('weddingId') weddingId: string,
    @Param('householdId', IdPipe) householdId: string,
    @Body({ schema: updateHouseholdRequestSchema }) body: UpdateHouseholdRequest,
  ): Promise<Household> {
    return this.guests.updateHousehold(weddingId, householdId, body);
  }

  @Delete('households/:householdId')
  @HttpCode(204)
  @RequirePermission('guests.edit')
  @ApiOperation({ operationId: 'deleteHousehold', summary: 'Удалить семью вместе с гостями' })
  @ApiNoContentResponse({ description: 'Удалено' })
  deleteHousehold(
    @Param('weddingId') weddingId: string,
    @Param('householdId', IdPipe) householdId: string,
  ): Promise<void> {
    return this.guests.deleteHousehold(weddingId, householdId);
  }

  @Post('households/:householdId/guests')
  @RequirePermission('guests.edit')
  @ApiOperation({ operationId: 'createGuest', summary: 'Добавить гостя в семью' })
  @ApiCreatedResponse({ description: 'Гость добавлен', standardSchema: guestSchema })
  @ApiConflictResponse({ description: 'Достигнут предел списка' })
  createGuest(
    @Param('weddingId') weddingId: string,
    @Param('householdId', IdPipe) householdId: string,
    @Body({ schema: createGuestRequestSchema }) body: CreateGuestRequest,
  ): Promise<Guest> {
    return this.guests.createGuest(weddingId, householdId, body);
  }

  @Patch('guests/:guestId')
  @RequirePermission('guests.edit')
  @ApiOperation({ operationId: 'updateGuest', summary: 'Изменить гостя или перенести в семью' })
  @ApiOkResponse({ description: 'Изменено', standardSchema: guestSchema })
  updateGuest(
    @Param('weddingId') weddingId: string,
    @Param('guestId', IdPipe) guestId: string,
    @Body({ schema: updateGuestRequestSchema }) body: UpdateGuestRequest,
  ): Promise<Guest> {
    return this.guests.updateGuest(weddingId, guestId, body);
  }

  @Delete('guests/:guestId')
  @HttpCode(204)
  @RequirePermission('guests.edit')
  @ApiOperation({ operationId: 'deleteGuest', summary: 'Удалить гостя' })
  @ApiNoContentResponse({ description: 'Удалено' })
  deleteGuest(
    @Param('weddingId') weddingId: string,
    @Param('guestId', IdPipe) guestId: string,
  ): Promise<void> {
    return this.guests.deleteGuest(weddingId, guestId);
  }
}
