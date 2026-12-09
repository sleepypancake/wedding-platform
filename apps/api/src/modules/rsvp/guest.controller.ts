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
  guestInvitationSchema,
  submitRsvpRequestSchema,
  type GuestInvitation,
  type SubmitRsvpRequest,
} from '@wedding/contracts';
import { Public } from '../auth/public.decorator.js';
import { bearerToken } from './guest-token.js';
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
@Controller('guest')
export class GuestController {
  constructor(@Inject(RsvpService) private readonly rsvp: RsvpService) {}

  @Get('invitation')
  @Header('Cache-Control', 'no-store')
  @tokenHeader
  @ApiOperation({ operationId: 'getGuestInvitation', summary: 'Приглашение гостя и его ответ' })
  @ApiOkResponse({ description: 'Приглашение', standardSchema: guestInvitationSchema })
  invitation(@Headers('authorization') authorization?: string): Promise<GuestInvitation> {
    return this.rsvp.view(this.token(authorization));
  }

  @Put('rsvp')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @tokenHeader
  @ApiOperation({ operationId: 'submitGuestRsvp', summary: 'Отправить или изменить ответ' })
  @ApiOkResponse({ description: 'Ответ сохранён', standardSchema: guestInvitationSchema })
  @ApiBadRequestResponse({ description: 'Ответ неполный или не подходит к анкете' })
  @ApiConflictResponse({ description: 'Срок ответа прошёл или состав приглашения изменился' })
  submit(
    @Headers('authorization') authorization: string | undefined,
    @Body({ schema: submitRsvpRequestSchema }) body: SubmitRsvpRequest,
  ): Promise<GuestInvitation> {
    return this.rsvp.submit(this.token(authorization), body);
  }

  private token(authorization: string | undefined): string {
    const token = bearerToken(authorization);
    if (!token) throw new NotFoundException();
    return token;
  }
}
