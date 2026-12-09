import { describe, expect, it } from 'vitest';
import type { StorageLike } from './storage.js';
import {
  browserLanguages,
  LOCALE_STORAGE_KEY,
  matchLocale,
  pickLocale,
  pickText,
  readChosenLocale,
  saveChosenLocale,
} from './locale.js';

const SUPPORTED = ['ru', 'en'];

const blocked: StorageLike = {
  getItem: () => {
    throw new Error('test: blocked');
  },
  setItem: () => {
    throw new Error('test: blocked');
  },
  removeItem: () => {
    throw new Error('test: blocked');
  },
};

describe('matchLocale', () => {
  it('находит точное совпадение без учёта регистра', () => {
    expect(matchLocale('RU', SUPPORTED)).toBe('ru');
    expect(matchLocale('en', SUPPORTED)).toBe('en');
  });

  it('региональный вариант подходит к основному языку', () => {
    expect(matchLocale('en-US', SUPPORTED)).toBe('en');
    expect(matchLocale('ru_RU', SUPPORTED)).toBe('ru');
  });

  it.each([undefined, null, '', 'de', 'xx-YY', '   '])('%j — подходящего нет', (tag) => {
    expect(matchLocale(tag, SUPPORTED)).toBeUndefined();
  });

  it('пустой список поддерживаемых — подходящего нет', () => {
    expect(matchLocale('ru', [])).toBeUndefined();
  });
});

describe('pickLocale: цепочка выбора (ADR-05)', () => {
  const base = { supported: SUPPORTED, fallback: 'ru' };

  it('1. свой выбор гостя важнее всего', () => {
    expect(pickLocale({ ...base, chosen: 'en', fromLink: 'ru', browser: ['ru'] })).toBe('en');
  });

  it('2. без выбора — язык из ссылки', () => {
    expect(pickLocale({ ...base, fromLink: 'en', browser: ['ru'] })).toBe('en');
  });

  it('3. без ссылки — язык браузера, первый из подходящих', () => {
    expect(pickLocale({ ...base, browser: ['de', 'en-GB', 'ru'] })).toBe('en');
  });

  it('4. иначе — основной язык свадьбы', () => {
    expect(pickLocale({ supported: SUPPORTED, browser: ['de'], fallback: 'en' })).toBe('en');
  });

  it('сбой шага — переход к следующему', () => {
    // неизвестный язык в ссылке, выбор, которого сайт не умеет, и пустой список языков браузера
    expect(pickLocale({ ...base, chosen: 'fr', fromLink: 'zz', browser: [] })).toBe('ru');
    expect(pickLocale({ ...base, chosen: 'fr', fromLink: 'zz', browser: ['en'] })).toBe('en');
    expect(pickLocale({ ...base, chosen: null, fromLink: undefined })).toBe('ru');
  });

  it('основной язык свадьбы, которого сайт не умеет, не выбирается', () => {
    expect(pickLocale({ supported: SUPPORTED, fallback: 'de' })).toBe('ru');
  });

  it('ничего не подошло — первый язык сайта', () => {
    expect(pickLocale({ supported: ['en', 'ru'], browser: ['de'], fallback: 'de' })).toBe('en');
  });

  it('пустой список языков сайта не ломает выбор', () => {
    expect(pickLocale({ supported: [], browser: ['en'] })).toBe('ru');
  });
});

describe('browserLanguages', () => {
  it('берёт список предпочтений', () => {
    expect(browserLanguages({ languages: ['en-US', 'ru'], language: 'en-US' })).toEqual([
      'en-US',
      'ru',
    ]);
  });

  it('без списка берёт один язык', () => {
    expect(browserLanguages({ languages: [], language: 'ru-RU' })).toEqual(['ru-RU']);
    expect(browserLanguages({ language: 'ru' })).toEqual(['ru']);
  });

  it.each([
    undefined,
    null,
    {},
    { languages: [], language: '' },
    { languages: null, language: null },
  ])('пустой navigator %j — пустой список', (navigator) => {
    expect(browserLanguages(navigator)).toEqual([]);
  });
});

describe('выбор языка гостем', () => {
  it('сохраняется на устройстве и читается', () => {
    const data = new Map<string, string>();
    const storage: StorageLike = {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => void data.set(key, value),
      removeItem: (key) => void data.delete(key),
    };

    saveChosenLocale(storage, 'en');

    expect(data.get(LOCALE_STORAGE_KEY)).toBe('en');
    expect(readChosenLocale(storage)).toBe('en');
  });

  it('запрещённое или отсутствующее хранилище — выбора нет, ошибки нет', () => {
    expect(() => saveChosenLocale(blocked, 'en')).not.toThrow();
    expect(readChosenLocale(blocked)).toBeNull();
    expect(readChosenLocale(null)).toBeNull();
    expect(readChosenLocale(undefined)).toBeNull();
  });
});

describe('pickText: текст вопроса по языку (ADR-04)', () => {
  const text = { ru: 'Меню', en: 'Menu' };

  it('язык гостя', () => {
    expect(pickText(text, 'en', 'ru')).toBe('Menu');
  });

  it('нет языка гостя — основной язык свадьбы', () => {
    expect(pickText({ ru: 'Меню', de: 'Menü' }, 'en', 'ru')).toBe('Меню');
  });

  it('нет и основного — любой имеющийся', () => {
    expect(pickText({ de: 'Menü' }, 'en', 'ru')).toBe('Menü');
  });

  it('региональный язык гостя подходит к основному', () => {
    expect(pickText(text, 'en-GB', 'ru')).toBe('Menu');
  });

  it('пустой текст — пустая строка', () => {
    expect(pickText({}, 'en', 'ru')).toBe('');
  });
});
