import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { HttpRequest } from './auth-user.js';

export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  return context.switchToHttp().getRequest<HttpRequest>().user;
});
