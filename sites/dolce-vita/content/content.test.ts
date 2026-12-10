import {
  dolceVitaSchema,
  findPublishIssues,
  resolveContent,
  resolvedContentSchema,
  sectionDraftSchema,
} from '@wedding/contracts';
import { describe, expect, it } from 'vitest';
import { siteConfig } from '@/site.config';
import { DEFAULT_SAMPLE, fixtureSections, parseSample } from './fixtures';
import { isSiteLocale, LOCALE_LABELS, uiFor } from './index';

// Все пути к значениям: «nav.schedule»; функции подписей вызываются с образцом
function paths(value: unknown, prefix = ''): string[] {
  if (typeof value === 'string') return [prefix];
  if (typeof value === 'function') return [`${prefix}()`];
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, item]) =>
      paths(item, prefix ? `${prefix}.${key}` : key),
    );
  }
  return [`${prefix}:не строка`];
}

function valueAt(root: unknown, path: string): string {
  const call = path.endsWith('()');
  const node = path
    .replace(/\(\)$/, '')
    .split('.')
    .reduce<unknown>((item, key) => (item as Record<string, unknown>)[key], root);
  return call ? String((node as (arg: never) => unknown)('Анна и Михаил' as never)) : String(node);
}

const locales = siteConfig.locales;

describe('тексты интерфейса', () => {
  const reference = paths(uiFor('ru'));

  it('языки сайта известны и подписаны на своём языке', () => {
    for (const locale of locales) {
      expect(isSiteLocale(locale)).toBe(true);
      expect(LOCALE_LABELS[locale]).toBeTruthy();
    }
    expect(isSiteLocale('de')).toBe(false);
    expect(locales).toContain(siteConfig.mainLocale);
  });

  it.each(locales)('%s: те же поля, что в основном языке', (locale) => {
    expect(paths(uiFor(locale))).toEqual(reference);
  });

  it.each(locales)('%s: нет пустых строк и нет "undefined"', (locale) => {
    const ui = uiFor(locale);
    for (const path of paths(ui)) {
      const value = valueAt(ui, path);
      expect(value.trim(), path).not.toBe('');
      expect(value, path).not.toMatch(/undefined|\[object/);
    }
  });

  it('армянские подписи написаны армянскими буквами', () => {
    const hy = uiFor('hy');
    expect(hy.schedule.title).toMatch(/[Ա-և]/);
    expect(hy.location.title).toMatch(/[Ա-և]/);
    expect(hy.wishes.title).toMatch(/[Ա-և]/);
  });

  it('в подписях нет адресов и почты', () => {
    for (const locale of locales) {
      const ui = uiFor(locale);
      const text = paths(ui)
        .map((path) => valueAt(ui, path))
        .join('\n');
      expect(text).not.toMatch(/https?:|@|\.com|\.ru\b/);
    }
  });
});

describe('образец наполнения (фикстуры)', () => {
  it('обычный образец проходит проверку публикации на всех языках', () => {
    expect(findPublishIssues(dolceVitaSchema, fixtureSections(), locales)).toEqual([]);
  });

  it.each([
    'e1-p1-dempty-w0',
    'e8-p2-dfull-w2',
    'e12-p3-dgrid-w6',
    'e15-p4-dtext-w1',
    'e4-p1-dfull-w6',
  ])('%s: черновик в пределах схемы и готов к публикации', (value) => {
    const sections = fixtureSections(parseSample(value)!);
    for (const section of dolceVitaSchema.sections) {
      const draft = sections[section.key];
      expect(sectionDraftSchema(section, locales).safeParse(draft).success, section.key).toBe(true);
    }
    expect(findPublishIssues(dolceVitaSchema, sections, locales)).toEqual([]);
  });

  it.each(locales)('%s: наполнение языка собирается и проходит схему сайта', (locale) => {
    const content = resolveContent(dolceVitaSchema, fixtureSections(DEFAULT_SAMPLE), locale);
    expect(resolvedContentSchema(dolceVitaSchema).safeParse(content).success).toBe(true);
  });

  it('обычный образец — как в макете: восемь событий со временем по возрастанию', () => {
    const content = resolveContent(dolceVitaSchema, fixtureSections(), 'ru') as {
      schedule: { events: { time: string }[] };
    };
    const times = content.schedule.events.map((event) => event.time);
    expect(times).toHaveLength(8);
    expect([...times].sort()).toEqual(times);
  });

  it('варианты образца разбираются только в пределах схемы', () => {
    expect(parseSample('e12-p3-dgrid-w6')).toEqual({
      events: 12,
      points: 3,
      dress: 'grid',
      wishes: 6,
    });
    for (const bad of [
      'e0-p1-dfull-w0',
      'e16-p1-dfull-w0',
      'e8-p5-dfull-w0',
      'e8-p1-dfull-w7',
      'x',
    ]) {
      expect(parseSample(bad), bad).toBeNull();
    }
  });

  it('ссылки в образце — только вымышленные или на карту площадки из макета', () => {
    const json = JSON.stringify(fixtureSections(parseSample('e15-p4-dfull-w6')!));
    for (const url of json.match(/https?:\/\/[^"]+/g) ?? []) {
      expect(url).toMatch(/^https:\/\/(example\.test\/|yandex\.com\/maps\/)/);
    }
    expect(json).not.toMatch(/@/);
  });
});
