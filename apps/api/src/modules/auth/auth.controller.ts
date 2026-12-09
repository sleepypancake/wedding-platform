import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiGoneResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import {
  acceptLinkRequestSchema,
  acceptLinkResponseSchema,
  loginRequestSchema,
  meResponseSchema,
  type AcceptLinkRequest,
  type AcceptLinkResponse,
  type LoginRequest,
  type MeResponse,
} from '@wedding/contracts';
import type { AppConfig } from '../../shared/config.js';
import { APP_CONFIG } from '../../shared/config.module.js';
import { AccessService } from '../access/access.service.js';
import { AccountLinkService } from './account-link.service.js';
import type { AuthUser, HttpRequest } from './auth-user.js';
import { AuthService, invalidCredentials } from './auth.service.js';
import { CurrentUser } from './current-user.decorator.js';
import { Public } from './public.decorator.js';
import {
  readCookie,
  sessionCookieName,
  sessionCookieOptions,
  type CookieResponse,
} from './session-cookie.js';
import { SESSION_MAX_MS, SessionService } from './session.service.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(AccessService) private readonly access: AccessService,
    @Inject(AccountLinkService) private readonly links: AccountLinkService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'login', summary: 'Вход по email и паролю' })
  @ApiOkResponse({ description: 'Вход выполнен', standardSchema: meResponseSchema })
  @ApiUnauthorizedResponse({ description: 'Неверный email или пароль' })
  @ApiForbiddenResponse({ description: 'Запрос с чужого источника' })
  @ApiTooManyRequestsResponse({ description: 'Слишком много попыток' })
  async login(
    @Body({ schema: loginRequestSchema }) body: LoginRequest,
    @Res({ passthrough: true }) response: CookieResponse,
  ): Promise<MeResponse> {
    const { user, passwordHash } = await this.auth.checkCredentials(body);
    const token = await this.sessions.create(user.id, passwordHash);
    if (!token) throw invalidCredentials();
    const secure = this.config.COOKIE_SECURE;

    // cookie живёт предельный срок; простой и отзыв проверяет сервер
    response.cookie(sessionCookieName(secure), token, {
      ...sessionCookieOptions(secure),
      maxAge: SESSION_MAX_MS,
    });

    return this.describe(user);
  }

  @Public()
  @Post('accept-link')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  // только лимит по IP: email в запросе нет, и общий пустой счётчик запирал бы всех
  @SkipThrottle({ 'login-email': true })
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'acceptLink', summary: 'Задать пароль по одноразовой ссылке' })
  @ApiOkResponse({ description: 'Пароль задан', standardSchema: acceptLinkResponseSchema })
  @ApiGoneResponse({ description: 'Ссылка недействительна или истекла' })
  @ApiForbiddenResponse({ description: 'Запрос с чужого источника' })
  @ApiTooManyRequestsResponse({ description: 'Слишком много попыток' })
  async acceptLink(
    @Body({ schema: acceptLinkRequestSchema }) body: AcceptLinkRequest,
  ): Promise<AcceptLinkResponse> {
    return { email: await this.links.accept(body) };
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ operationId: 'logout', summary: 'Выход' })
  @ApiNoContentResponse({ description: 'Сессия завершена или её не было' })
  @ApiForbiddenResponse({ description: 'Запрос с чужого источника' })
  async logout(
    @Req() request: HttpRequest,
    @Res({ passthrough: true }) response: CookieResponse,
  ): Promise<void> {
    const secure = this.config.COOKIE_SECURE;
    const name = sessionCookieName(secure);
    const token = readCookie(request.headers.cookie, name);

    if (token) await this.sessions.delete(token);
    response.clearCookie(name, sessionCookieOptions(secure));
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'getMe', summary: 'Текущий пользователь, его свадьбы и права' })
  @ApiOkResponse({ description: 'Сессия действует', standardSchema: meResponseSchema })
  @ApiUnauthorizedResponse({ description: 'Нет действующей сессии' })
  me(@CurrentUser() user: AuthUser): Promise<MeResponse> {
    return this.describe(user);
  }

  private async describe(user: AuthUser): Promise<MeResponse> {
    return {
      email: user.email,
      isPlatformAdmin: user.isPlatformAdmin,
      weddings: await this.access.listWeddings(user),
    };
  }
}
