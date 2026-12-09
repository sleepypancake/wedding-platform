import { safeGet, safeRemove, safeSet, type StorageLike } from './storage.js';

export const TOKEN_STORAGE_KEY = 'wedding-invitation-token';

// 32 случайных байта в base64url — как выдаёт API
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export const isToken = (value: string | null | undefined): value is string =>
  typeof value === 'string' && TOKEN_PATTERN.test(value);

// «#<токен>» → токен; всё остальное, в том числе чужой фрагмент, — null
export function tokenFromHash(hash: string): string | null {
  const value = hash.startsWith('#') ? hash.slice(1) : hash;
  return isToken(value) ? value : null;
}

export interface TokenEnvironment {
  location: { hash: string; pathname: string; search: string };
  history: { replaceState(data: unknown, unused: string, url?: string | null): void };
  // sessionStorage; может быть недоступен
  storage: StorageLike | null | undefined;
}

// Токен приходит во фрагменте ссылки (ADR-01). Его читают, убирают из адресной строки и
// хранят на время вкладки: после перезагрузки или смены языка он не теряется.
export function captureToken({ location, history, storage }: TokenEnvironment): string | null {
  const fromHash = tokenFromHash(location.hash);

  if (fromHash) {
    safeSet(storage, TOKEN_STORAGE_KEY, fromHash);
    try {
      history.replaceState(null, '', `${location.pathname}${location.search}`);
    } catch {
      // адрес остаётся как есть: токен всё равно прочитан
    }
    return fromHash;
  }

  const stored = safeGet(storage, TOKEN_STORAGE_KEY);
  return isToken(stored) ? stored : null;
}

export function forgetToken(storage: StorageLike | null | undefined): void {
  safeRemove(storage, TOKEN_STORAGE_KEY);
}
