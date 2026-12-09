import { Controller, Get, Header, Inject, Param } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { responsesOverviewSchema, type ResponsesOverview } from '@wedding/contracts';
import { RequirePermission } from '../access/require-permission.decorator.js';
import { ResponsesService } from './responses.service.js';

@ApiTags('responses')
@ApiUnauthorizedResponse({ description: 'Нет действующей сессии' })
@ApiForbiddenResponse({ description: 'Нет права' })
@ApiNotFoundResponse({ description: 'Свадьбы нет или она чужая' })
@Controller('weddings/:weddingId/responses')
export class ResponsesController {
  constructor(@Inject(ResponsesService) private readonly responses: ResponsesService) {}

  @Get()
  @RequirePermission('guests.view')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'getResponses', summary: 'Сводка и ответы гостей по семьям' })
  @ApiOkResponse({ description: 'Ответы', standardSchema: responsesOverviewSchema })
  get(@Param('weddingId') weddingId: string): Promise<ResponsesOverview> {
    return this.responses.overview(weddingId);
  }
}
