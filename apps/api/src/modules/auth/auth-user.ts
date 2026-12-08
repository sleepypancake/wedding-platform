import type { IncomingHttpHeaders } from 'node:http';
import type { AccessRole } from '@wedding/contracts';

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
  // заполняет WeddingAccessGuard на маршрутах свадьбы
  weddingRole?: AccessRole;
}
