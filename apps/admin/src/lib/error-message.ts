import { ApiError } from '@/api';

const COMMON: Record<number, string> = {
  400: 'Проверьте заполнение полей',
  403: 'Недостаточно прав',
  404: 'Запись не найдена. Обновите страницу',
  429: 'Слишком много попыток. Попробуйте позже',
};

// overrides — что значит этот код именно для данного действия
export function errorMessage(error: unknown, overrides: Record<number, string> = {}): string {
  const status = error instanceof ApiError ? error.status : undefined;
  const known = status === undefined ? undefined : (overrides[status] ?? COMMON[status]);

  return known ?? 'API недоступен. Попробуйте ещё раз';
}
