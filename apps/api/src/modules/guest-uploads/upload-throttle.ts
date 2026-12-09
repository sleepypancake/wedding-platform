import { minutes, type ThrottlerModuleOptions } from '@nestjs/throttler';
import { hashToken } from '../../shared/secret-token.js';
import { bearerToken } from '../rsvp/guest-token.js';

export const UPLOAD_REQUESTS_PER_TOKEN = 60;
// сайты свадеб видят от гостей один адрес, поэтому щедро (ADR-03)
export const UPLOAD_REQUESTS_PER_IP = 300;

function tokenTracker(request: Record<string, unknown>): string {
  const headers = request.headers as { authorization?: string } | undefined;
  const token = bearerToken(headers?.authorization);

  return token ? hashToken(token) : '';
}

// Счётчики в памяти процесса: при нескольких экземплярах API их нужно вынести
export const uploadThrottle: ThrottlerModuleOptions = {
  errorMessage: 'Слишком много запросов, попробуйте позже',
  throttlers: [
    { name: 'upload-ip', limit: UPLOAD_REQUESTS_PER_IP, ttl: minutes(10) },
    {
      name: 'upload-token',
      limit: UPLOAD_REQUESTS_PER_TOKEN,
      ttl: minutes(10),
      getTracker: tokenTracker,
    },
  ],
};
