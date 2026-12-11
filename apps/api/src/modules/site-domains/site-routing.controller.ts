import {
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  NotFoundException,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { siteResolveSchema, type SiteResolve } from '@wedding/contracts';
import { Public } from '../auth/public.decorator.js';
import { DomainsService } from './domains.service.js';

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length <= 300 ? value : undefined;

// Маршруты для сервера сайта и прокси (ADR-02, ADR-03 плана site-domains). Без входа: отвечают
// только про проверенные адреса, названий свадеб и личных данных в ответе нет.
@ApiTags('site')
@Public()
@UseGuards(ThrottlerGuard)
@ApiNotFoundResponse({ description: 'Адрес неизвестен, не проверен или сайт другого дизайна' })
@ApiTooManyRequestsResponse({ description: 'Слишком много запросов' })
@Controller('site')
export class SiteRoutingController {
  constructor(@Inject(DomainsService) private readonly domains: DomainsService) {}

  @Get('resolve')
  @Header('Cache-Control', 'no-store')
  @ApiQuery({ name: 'host', description: 'Адрес из запроса гостя (Host)', required: true })
  @ApiQuery({
    name: 'frontendKey',
    description: 'Дизайн сервера сайта: адрес сайта другого дизайна — 404',
    required: false,
  })
  @ApiOperation({ operationId: 'resolveSite', summary: 'Свадьба по адресу сайта' })
  @ApiOkResponse({ description: 'Свадьба и основной адрес', standardSchema: siteResolveSchema })
  async resolve(
    @Query('host') host: unknown,
    @Query('frontendKey') frontendKey: unknown,
  ): Promise<SiteResolve> {
    const value = text(host);
    const found = value ? await this.domains.resolve(value, text(frontendKey)) : null;
    if (!found) throw new NotFoundException();
    return found;
  }

  // Caddy спрашивает перед выпуском сертификата по запросу: 200 — выпускать
  @Get('tls-allowed')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiQuery({ name: 'domain', description: 'Адрес, для которого нужен сертификат', required: true })
  @ApiOperation({
    operationId: 'siteTlsAllowed',
    summary: 'Можно ли выпустить сертификат для адреса: только проверенные адреса',
  })
  @ApiOkResponse({ description: 'Можно' })
  async tlsAllowed(@Query('domain') domain: unknown): Promise<void> {
    const value = text(domain);
    if (!value || !(await this.domains.tlsAllowed(value))) throw new NotFoundException();
  }
}
