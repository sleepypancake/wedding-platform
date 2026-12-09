import { minutes, type ThrottlerModuleOptions } from '@nestjs/throttler';
import { hashToken } from '../../shared/secret-token.js';
import { bearerToken } from '../rsvp/guest-token.js';

export const GALLERY_REQUESTS_PER_IP = 600;
export const GALLERY_REQUESTS_PER_TOKEN = 120;
// неверные пароли: по альбому и адресу вместе (ADR-03)
export const UNLOCK_ATTEMPTS_PER_ALBUM_AND_IP = 10;
export const UNLOCK_THROTTLE_NAME = 'album-unlock';

type Request = Record<string, unknown>;

const headerToken = (request: Request) =>
  bearerToken((request.headers as { authorization?: string } | undefined)?.authorization);

// Счётчик по токену считает хеш: сам токен в память счётчика не попадает
const tokenTracker = (request: Request) => {
  const token = headerToken(request);
  return token ? hashToken(token) : '';
};

const unlockTracker = (request: Request) => {
  const albumId = (request.params as { albumId?: string } | undefined)?.albumId ?? '';
  // Postgres не различает регистр в uuid: без приведения один альбом считался бы под разными ключами
  return `${albumId.toLowerCase()}:${String(request.ip ?? '')}`;
};

// Счётчики в памяти процесса: при нескольких экземплярах API их нужно вынести.
// Лимит по адресу общий, пока сайт не передаёт настоящий адрес гостя (ADR-03).
export const galleryThrottle: ThrottlerModuleOptions = {
  errorMessage: 'Слишком много запросов, попробуйте позже',
  throttlers: [
    { name: 'gallery-ip', limit: GALLERY_REQUESTS_PER_IP, ttl: minutes(10) },
    {
      name: 'gallery-token',
      limit: GALLERY_REQUESTS_PER_TOKEN,
      ttl: minutes(10),
      getTracker: tokenTracker,
      // без токена (открытые альбомы) счётчика по токену нет
      skipIf: (context) => !headerToken(context.switchToHttp().getRequest<Request>()),
    },
    {
      name: UNLOCK_THROTTLE_NAME,
      limit: UNLOCK_ATTEMPTS_PER_ALBUM_AND_IP,
      ttl: minutes(10),
      getTracker: unlockTracker,
    },
  ],
};
