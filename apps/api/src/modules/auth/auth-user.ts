import type { IncomingHttpHeaders } from 'node:http';

export interface AuthUser {
  id: string;
  email: string;
  isPlatformAdmin: boolean;
}

// То, что нужно от запроса Express, без зависимости от его типов
export interface HttpRequest {
  method: string;
  headers: IncomingHttpHeaders;
  params: Record<string, unknown>;
  // заполняет SessionGuard
  user?: AuthUser;
}
