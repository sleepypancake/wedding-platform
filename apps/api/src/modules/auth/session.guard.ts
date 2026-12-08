import {
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AppConfig } from '../../shared/config.js';
import { APP_CONFIG } from '../../shared/config.module.js';
import type { HttpRequest } from './auth-user.js';
import { PUBLIC_ROUTE } from './public.decorator.js';
import { readCookie, sessionCookieName } from './session-cookie.js';
import { SessionService } from './session.service.js';

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<HttpRequest>();
    const name = sessionCookieName(this.config.COOKIE_SECURE);
    const token = readCookie(request.headers.cookie, name);
    const user = token ? await this.sessions.authenticate(token) : null;
    if (!user) throw new UnauthorizedException();

    request.user = user;
    return true;
  }
}
