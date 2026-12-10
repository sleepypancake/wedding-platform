import { minutes, type ThrottlerModuleOptions } from '@nestjs/throttler';

// Маршруты для сервера сайта (ADR-04 плана site-content). Их вызывает сервер сайта, а не гость,
// и страницы кэшируются, поэтому предел щедрый: он только останавливает перебор.
export const SITE_REQUESTS_PER_IP = 1200;

// Счётчик в памяти процесса: при нескольких экземплярах API его нужно вынести
export const siteThrottle: ThrottlerModuleOptions = {
  errorMessage: 'Слишком много запросов, попробуйте позже',
  throttlers: [{ name: 'site-ip', limit: SITE_REQUESTS_PER_IP, ttl: minutes(10) }],
};
