// То, что нужно от sessionStorage и localStorage. Хранилище бывает запрещено (приватный
// режим, настройки браузера): любой сбой — это «значения нет», страница не ломается.
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function safeGet(storage: StorageLike | null | undefined, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function safeSet(storage: StorageLike | null | undefined, key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // квота или запрет: значение просто не сохранится
  }
}

export function safeRemove(storage: StorageLike | null | undefined, key: string): void {
  try {
    storage?.removeItem(key);
  } catch {
    // см. safeSet
  }
}
