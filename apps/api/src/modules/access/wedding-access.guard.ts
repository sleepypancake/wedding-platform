import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { z } from 'zod';
import type { HttpRequest } from '../auth/auth-user.js';
import { AccessService } from './access.service.js';
import { RequirePermission } from './require-permission.decorator.js';
import { can } from './role-permissions.js';

const weddingIdSchema = z.guid();

// Доступ к свадьбе (ADR-03). Всё, что настроено неполно, закрыто для всех.
@Injectable()
export class WeddingAccessGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AccessService) private readonly access: AccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const permission = this.reflector.getAllAndOverride(RequirePermission, [
      context.getHandler(),
      context.getClass(),
    ]);
    const { params, user } = context.switchToHttp().getRequest<HttpRequest>();
    const { weddingId } = params;

    if (weddingId === undefined && permission === undefined) return true;
    // маршрут свадьбы без права, право без :weddingId или открытый маршрут свадьбы
    if (typeof weddingId !== 'string' || permission === undefined || !user) {
      throw new ForbiddenException();
    }

    const role = weddingIdSchema.safeParse(weddingId).success
      ? await this.access.roleIn(user, weddingId)
      : null;
    // не участнику не раскрываем, что свадьба существует
    if (!role) throw new NotFoundException();
    if (!can(role, permission)) throw new ForbiddenException();

    return true;
  }
}
