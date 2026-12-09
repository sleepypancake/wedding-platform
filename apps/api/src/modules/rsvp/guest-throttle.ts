import { minutes, type ThrottlerModuleOptions } from '@nestjs/throttler';
import { hashToken } from '../../shared/secret-token.js';
import { bearerToken } from './guest-token.js';

export const GUEST_REQUESTS_PER_TOKEN = 60;
// щедро: серверы сайтов свадеб видят от гостей один и тот же адрес (ADR-01)
export const GUEST_REQUESTS_PER_IP = 600;

// Счётчик по токену считает хеш: сам токен в память счётчика не попадает.
// Заголовок без токена считается общим пустым счётчиком.
function tokenTracker(request: Record<string, unknown>): string {
  const headers = request.headers as { authorization?: string } | undefined;
  const token = bearerToken(headers?.authorization);

  return token ? hashToken(token) : '';
}

// Счётчики в памяти процесса: при нескольких экземплярах API их нужно вынести
export const guestThrottle: ThrottlerModuleOptions = {
  errorMessage: 'Слишком много запросов, попробуйте позже',
  throttlers: [
    { name: 'guest-ip', limit: GUEST_REQUESTS_PER_IP, ttl: minutes(10) },
    {
      name: 'guest-token',
      limit: GUEST_REQUESTS_PER_TOKEN,
      ttl: minutes(10),
      getTracker: tokenTracker,
    },
  ],
};
