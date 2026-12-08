import {
  ForbiddenException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { HttpRequest } from './auth-user.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function isSameOrigin({ headers }: HttpRequest): boolean {
  const site = headers['sec-fetch-site'];
  if (site !== undefined) return site === 'same-origin' || site === 'none';

  const { origin, host } = headers;
  // без обоих заголовков это не браузер: чужой страницы, от которой защищаемся, нет
  if (origin === undefined) return true;

  return URL.canParse(origin) && new URL(origin).host === host;
}

// Защита от CSRF (ADR-01): SameSite не защищает от соседних поддоменов
@Injectable()
export class SameOriginGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<HttpRequest>();

    if (SAFE_METHODS.has(request.method) || isSameOrigin(request)) return true;

    throw new ForbiddenException('Запрос с чужого источника');
  }
}
