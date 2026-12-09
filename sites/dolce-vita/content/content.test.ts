import { describe, expect, it } from 'vitest';
import { siteConfig } from '@/site.config';
import { contentFor, isSiteLocale, LOCALE_LABELS } from './index';

// Все пути к строкам в тексте: «schedule.items.0.title»
function paths(value: unknown, prefix = ''): string[] {
  if (typeof value === 'string') return [prefix];
  if (Array.isArray(value)) return value.flatMap((item, i) => paths(item, `${prefix}.${i}`));
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, item]) =>
      paths(item, prefix ? `${prefix}.${key}` : key),
    );
  }
  return [`${prefix}:не строка`];
}

const valueAt = (root: unknown, path: string) =>
  path.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], root);

describe('тексты сайта', () => {
  const locales = siteConfig.locales;
  const reference = paths(contentFor('ru'));

  it('языки сайта известны и подписаны на своём языке', () => {
    for (const locale of locales) {
      expect(isSiteLocale(locale)).toBe(true);
      expect(LOCALE_LABELS[locale]).toBeTruthy();
    }
    expect(isSiteLocale('de')).toBe(false);
    expect(locales).toContain(siteConfig.mainLocale);
  });

  it.each(locales)('%s: те же поля и те же длины списков, что в основном языке', (locale) => {
    expect(paths(contentFor(locale))).toEqual(reference);
  });

  it.each(locales)('%s: нет пустых строк и нет "undefined"', (locale) => {
    const content = contentFor(locale);
    for (const path of paths(content)) {
      const value = valueAt(content, path);
      expect(typeof value === 'string' && value.trim() !== '', path).toBe(true);
      expect(String(value)).not.toMatch(/undefined|\[object/);
    }
  });

  it.each(locales)('%s: восемь событий со временем по возрастанию', (locale) => {
    const items = contentFor(locale).schedule.items;
    expect(items).toHaveLength(8);
    const times = items.map((item) => item.time);
    for (const time of times) expect(time).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
    expect([...times].sort()).toEqual(times);
  });

  it('армянский текст написан армянскими буквами', () => {
    const hy = contentFor('hy');
    expect(hy.meta.title).toMatch(/[Ա-և]/);
    expect(hy.schedule.title).toMatch(/[Ա-և]/);
    expect(hy.dressCode.title).toMatch(/[Ա-և]/);
  });

  it('в текстах нет настоящих адресов и почты', () => {
    for (const locale of locales) {
      expect(JSON.stringify(contentFor(locale))).not.toMatch(/https?:|@|\.com|\.ru\b/);
    }
  });
});
