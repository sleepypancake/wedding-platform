import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { healthResponseSchema, type HealthResponse } from '@wedding/contracts';
import { Public } from '../auth/public.decorator.js';

@ApiTags('health')
@Public()
@Controller('health')
export class HealthController {
  @Get()
  @ApiOperation({ operationId: 'getHealth', summary: 'Состояние API' })
  @ApiOkResponse({ description: 'API работает', standardSchema: healthResponseSchema })
  check(): HealthResponse {
    return { status: 'ok' };
  }
}
