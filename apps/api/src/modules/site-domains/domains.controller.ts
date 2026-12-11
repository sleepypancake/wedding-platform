import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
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
  addDomainRequestSchema,
  domainCheckSchema,
  domainSchema,
  websiteDomainsSchema,
  type AddDomainRequest,
  type Domain,
  type DomainCheck,
  type WebsiteDomains,
} from '@wedding/contracts';
import { IdPipe } from '../../shared/id.pipe.js';
import { RequirePermission } from '../access/require-permission.decorator.js';
import { DomainsService } from './domains.service.js';

// Адреса сайта в админке (ADR-01 плана site-domains): видят все участники, меняет только
// администратор платформы
@ApiTags('website')
@ApiUnauthorizedResponse({ description: 'Нет действующей сессии' })
@ApiForbiddenResponse({ description: 'Нет права или запрос с чужого источника' })
@ApiNotFoundResponse({ description: 'Свадьбы, сайта или адреса нет' })
@Controller('weddings/:weddingId/website/domains')
export class DomainsController {
  constructor(@Inject(DomainsService) private readonly domains: DomainsService) {}

  @Get()
  @RequirePermission('wedding.view')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'listWebsiteDomains',
    summary: 'Адреса сайта и подсказка, какую запись DNS создать',
  })
  @ApiOkResponse({ description: 'Адреса', standardSchema: websiteDomainsSchema })
  list(@Param('weddingId') weddingId: string): Promise<WebsiteDomains> {
    return this.domains.list(weddingId);
  }

  @Post()
  @RequirePermission('wedding.manage')
  @ApiOperation({ operationId: 'addWebsiteDomain', summary: 'Добавить адрес сайта' })
  @ApiCreatedResponse({ description: 'Адрес добавлен', standardSchema: domainSchema })
  @ApiBadRequestResponse({ description: 'Не адрес: схема, путь, IP, localhost' })
  @ApiConflictResponse({ description: 'Адрес уже занят или достигнут предел адресов' })
  add(
    @Param('weddingId') weddingId: string,
    @Body({ schema: addDomainRequestSchema }) body: AddDomainRequest,
  ): Promise<Domain> {
    return this.domains.add(weddingId, body.hostname);
  }

  @Delete(':domainId')
  @HttpCode(204)
  @RequirePermission('wedding.manage')
  @ApiOperation({ operationId: 'deleteWebsiteDomain', summary: 'Удалить адрес сайта' })
  @ApiNoContentResponse({ description: 'Удалён' })
  @ApiConflictResponse({ description: 'Основной адрес удалить нельзя' })
  remove(
    @Param('weddingId') weddingId: string,
    @Param('domainId', IdPipe) domainId: string,
  ): Promise<void> {
    return this.domains.remove(weddingId, domainId);
  }

  @Post(':domainId/verify')
  @HttpCode(200)
  @RequirePermission('wedding.manage')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'verifyWebsiteDomain',
    summary: 'Проверить запись DNS своего домена',
  })
  @ApiOkResponse({ description: 'Итог проверки', standardSchema: domainCheckSchema })
  @ApiConflictResponse({ description: 'Не заданы домен платформы и адреса сервера' })
  verify(
    @Param('weddingId') weddingId: string,
    @Param('domainId', IdPipe) domainId: string,
  ): Promise<DomainCheck> {
    return this.domains.verify(weddingId, domainId);
  }

  @Post(':domainId/primary')
  @HttpCode(200)
  @RequirePermission('wedding.manage')
  @ApiOperation({
    operationId: 'makeWebsiteDomainPrimary',
    summary: 'Сделать адрес основным: от него строятся ссылки приглашений',
  })
  @ApiOkResponse({ description: 'Адрес основной', standardSchema: domainSchema })
  @ApiConflictResponse({ description: 'Адрес ещё не проверен' })
  makePrimary(
    @Param('weddingId') weddingId: string,
    @Param('domainId', IdPipe) domainId: string,
  ): Promise<Domain> {
    return this.domains.makePrimary(weddingId, domainId);
  }
}
