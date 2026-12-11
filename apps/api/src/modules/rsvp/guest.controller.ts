import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Inject,
  NotFoundException,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import {
  SITE_WEDDING_HEADER,
  guestInvitationSchema,
  submitRsvpRequestSchema,
  type GuestInvitation,
  type SubmitRsvpRequest,
} from '@wedding/contracts';
import { Public } from '../auth/public.decorator.js';
import { GuestTokens, siteWeddingHeader } from './guest-tokens.js';
import { RsvpService } from './rsvp.service.js';

const tokenHeader = ApiHeader({
  name: 'Authorization',
  description: 'Bearer <токен приглашения>: токен берётся из ссылки гостя',
  required: true,
});

// Маршруты гостя открыты, доступ — по токену приглашения (ADR-01). Их вызывает сервер сайта
// свадьбы, а не браузер гостя.
@ApiTags('guest')
@Public()
@UseGuards(ThrottlerGuard)
@ApiNotFoundResponse({ description: 'Ссылка недействительна: нет, отозвана, истекла' })
@ApiTooManyRequestsResponse({ description: 'Слишком много запросов' })
@siteWeddingHeader
@Controller('guest')
export class GuestController {
  constructor(
    @Inject(RsvpService) private readonly rsvp: RsvpService,
    @Inject(GuestTokens) private readonly tokens: GuestTokens,
  ) {}

  @Get('invitation')
  @Header('Cache-Control', 'no-store')
  @tokenHeader
  @ApiOperation({ operationId: 'getGuestInvitation', summary: 'Приглашение гостя и его ответ' })
  @ApiOkResponse({ description: 'Приглашение', standardSchema: guestInvitationSchema })
  async invitation(
    @Headers('authorization') authorization?: string,
    @Headers(SITE_WEDDING_HEADER) siteWedding?: string,
  ): Promise<GuestInvitation> {
    return this.rsvp.view(await this.token(authorization, siteWedding));
  }

  @Put('rsvp')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @tokenHeader
  @ApiOperation({ operationId: 'submitGuestRsvp', summary: 'Отправить или изменить ответ' })
  @ApiOkResponse({ description: 'Ответ сохранён', standardSchema: guestInvitationSchema })
  @ApiBadRequestResponse({ description: 'Ответ неполный или не подходит к анкете' })
  @ApiConflictResponse({ description: 'Срок ответа прошёл или состав приглашения изменился' })
  async submit(
    @Headers('authorization') authorization: string | undefined,
    @Body({ schema: submitRsvpRequestSchema }) body: SubmitRsvpRequest,
    @Headers(SITE_WEDDING_HEADER) siteWedding?: string,
  ): Promise<GuestInvitation> {
    return this.rsvp.submit(await this.token(authorization, siteWedding), body);
  }

  private async token(
    authorization: string | undefined,
    siteWedding: string | undefined,
  ): Promise<string> {
    const token = await this.tokens.token(authorization, siteWedding);
    if (!token) throw new NotFoundException();
    return token;
  }
}
