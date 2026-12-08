import { minutes, type ThrottlerModuleOptions } from '@nestjs/throttler';

export const LOGIN_ATTEMPTS_PER_EMAIL = 10;
export const LOGIN_ATTEMPTS_PER_IP = 30;

// Счётчик по email считает ту же строку, что и вход: регистр и пробелы не обходят лимит
function emailTracker(request: Record<string, unknown>): string {
  const email = (request.body as { email?: unknown } | undefined)?.email;

  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

// Счётчики в памяти процесса: при нескольких экземплярах API их нужно вынести
export const loginThrottle: ThrottlerModuleOptions = {
  errorMessage: 'Слишком много попыток входа, попробуйте позже',
  throttlers: [
    { name: 'login-ip', limit: LOGIN_ATTEMPTS_PER_IP, ttl: minutes(15) },
    {
      name: 'login-email',
      limit: LOGIN_ATTEMPTS_PER_EMAIL,
      ttl: minutes(15),
      getTracker: emailTracker,
    },
  ],
};
