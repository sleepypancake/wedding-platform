import { describe, expect, it, vi } from 'vitest';
import type { StorageLike } from './storage.js';
import { captureToken, forgetToken, tokenFromHash, TOKEN_STORAGE_KEY } from './token.js';

const TOKEN = 'a'.repeat(43);
const OTHER = 'b'.repeat(43);

function memoryStorage(
  initial: Record<string, string> = {},
): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

const brokenStorage: StorageLike = {
  getItem: () => {
    throw new Error('test: storage is blocked');
  },
  setItem: () => {
    throw new Error('test: storage is blocked');
  },
  removeItem: () => {
    throw new Error('test: storage is blocked');
  },
};

const environment = (hash: string, storage: StorageLike | null | undefined) => {
  const replaceState = vi.fn();
  return {
    replaceState,
    env: {
      location: { hash, pathname: '/ru/invite', search: '?x=1' },
      history: { replaceState },
      storage,
    },
  };
};

describe('tokenFromHash', () => {
  it('читает токен из фрагмента', () => {
    expect(tokenFromHash(`#${TOKEN}`)).toBe(TOKEN);
    expect(tokenFromHash(TOKEN)).toBe(TOKEN);
  });

  it.each([
    '',
    '#',
    '#short',
    `#${TOKEN}x`,
    '#' + 'a'.repeat(42),
    '#' + '!'.repeat(43),
    '#section-2',
  ])('чужой или битый фрагмент %j — не токен', (hash) => {
    expect(tokenFromHash(hash)).toBeNull();
  });
});

describe('captureToken', () => {
  it('берёт токен из фрагмента, запоминает на вкладке и убирает из адресной строки', () => {
    const storage = memoryStorage();
    const { env, replaceState } = environment(`#${TOKEN}`, storage);

    expect(captureToken(env)).toBe(TOKEN);
    expect(storage.data.get(TOKEN_STORAGE_KEY)).toBe(TOKEN);
    // путь и параметры остаются, фрагмент исчезает
    expect(replaceState).toHaveBeenCalledWith(null, '', '/ru/invite?x=1');
  });

  it('без фрагмента берёт токен, сохранённый на вкладке', () => {
    const { env, replaceState } = environment('', memoryStorage({ [TOKEN_STORAGE_KEY]: TOKEN }));

    expect(captureToken(env)).toBe(TOKEN);
    expect(replaceState).not.toHaveBeenCalled();
  });

  it('новая ссылка важнее сохранённой', () => {
    const storage = memoryStorage({ [TOKEN_STORAGE_KEY]: OTHER });

    expect(captureToken(environment(`#${TOKEN}`, storage).env)).toBe(TOKEN);
    expect(storage.data.get(TOKEN_STORAGE_KEY)).toBe(TOKEN);
  });

  it('ни фрагмента, ни сохранённого — токена нет', () => {
    expect(captureToken(environment('', memoryStorage()).env)).toBeNull();
  });

  it('битое сохранённое значение игнорируется', () => {
    expect(
      captureToken(environment('', memoryStorage({ [TOKEN_STORAGE_KEY]: 'junk' })).env),
    ).toBeNull();
  });

  it('чужой фрагмент не трогает адрес и не мешает сохранённому токену', () => {
    const { env, replaceState } = environment(
      '#section',
      memoryStorage({ [TOKEN_STORAGE_KEY]: TOKEN }),
    );

    expect(captureToken(env)).toBe(TOKEN);
    expect(replaceState).not.toHaveBeenCalled();
  });

  it('без sessionStorage токен всё равно читается из фрагмента', () => {
    for (const storage of [brokenStorage, null, undefined]) {
      const { env, replaceState } = environment(`#${TOKEN}`, storage);

      expect(captureToken(env)).toBe(TOKEN);
      expect(replaceState).toHaveBeenCalled();
    }
  });

  it('без sessionStorage и без фрагмента токена нет, ошибки нет', () => {
    expect(captureToken(environment('', brokenStorage).env)).toBeNull();
    expect(captureToken(environment('', null).env)).toBeNull();
  });

  it('сбой замены адреса не мешает прочитать токен', () => {
    const { env } = environment(`#${TOKEN}`, memoryStorage());
    env.history.replaceState.mockImplementation(() => {
      throw new Error('test: history is blocked');
    });

    expect(captureToken(env)).toBe(TOKEN);
  });

  it('забытый токен больше не читается', () => {
    const storage = memoryStorage({ [TOKEN_STORAGE_KEY]: TOKEN });

    forgetToken(storage);

    expect(captureToken(environment('', storage).env)).toBeNull();
    expect(() => forgetToken(brokenStorage)).not.toThrow();
  });
});
