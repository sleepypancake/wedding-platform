import { randomUUID } from 'node:crypto';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { isFrontendKey, SITE_SCHEMAS, siteSchemaOf } from './api.js';
import { dolceVitaSchema, type DolceVitaContent } from './dolce-vita.js';
import {
  collectMediaIds,
  findPublishIssues,
  resolveContent,
  resolvedContentSchema,
  sectionDraftSchema,
  type SectionDraft,
} from './validate.js';

const LOCALES = ['ru', 'en'];
const section = (key: string) => {
  const found = dolceVitaSchema.sections.find((item) => item.key === key);
  if (!found) throw new Error(key);
  return found;
};
const draftOf = (key: string, value: unknown) =>
  sectionDraftSchema(section(key), dolceVitaSchema.locales).safeParse(value);

// Наполнение, которое проходит публикацию на ru и en
function fullDraft(events = 2): Record<string, SectionDraft> {
  const ids = Array.from({ length: events }, () => randomUUID());
  const point = randomUUID();
  const texts = (locale: string) => ({
    events: Object.fromEntries(ids.map((id, i) => [id, { title: `${locale} ${i}` }])),
  });
  return {
    welcome: {
      content: {},
      translations: {
        ru: { nameFirst: 'Анна', nameSecond: 'Михаил' },
        en: { nameFirst: 'Anna', nameSecond: 'Mikhail' },
      },
    },
    schedule: {
      content: { events: ids.map((id, i) => ({ id, time: `1${i}:00`, illustration: 'cake' })) },
      translations: { ru: texts('ru'), en: texts('en') },
    },
    location: {
      content: { points: [{ id: point }] },
      translations: {
        ru: { points: { [point]: { name: 'Площадка' } } },
        en: { points: { [point]: { name: 'Venue' } } },
      },
    },
  };
}

describe('реестр дизайнов', () => {
  it('знает dolce-vita и не знает чужое', () => {
    expect(isFrontendKey('dolce-vita')).toBe(true);
    expect(isFrontendKey('demo')).toBe(false);
    expect(isFrontendKey('constructor')).toBe(false);
    expect(siteSchemaOf('dolce-vita')).toBe(SITE_SCHEMAS['dolce-vita']);
    expect(siteSchemaOf('unknown')).toBeNull();
  });

  it('пределы блоков dolce-vita — как решила владелица', () => {
    const repeat = (sectionKey: string, key: string) =>
      section(sectionKey).fields.find((field) => field.key === key) as {
        min: number;
        max: number;
      };
    expect(repeat('schedule', 'events')).toMatchObject({ min: 1, max: 15 });
    expect(repeat('location', 'points')).toMatchObject({ min: 1, max: 4 });
    expect(repeat('wishes', 'items')).toMatchObject({ min: 0, max: 6 });
    expect(repeat('dressCode', 'forHer')).toMatchObject({ max: 6 });
    expect(repeat('dressCode', 'forHim')).toMatchObject({ max: 6 });
  });

  it('ключи разделов и полей не повторяются', () => {
    const keys = dolceVitaSchema.sections.map((item) => item.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const item of dolceVitaSchema.sections) {
      const fields = item.fields.map((field) => field.key);
      expect(new Set(fields).size, item.key).toBe(fields.length);
    }
  });
});

describe('черновик раздела', () => {
  it('принимает пустой раздел и частично заполненный', () => {
    expect(draftOf('schedule', { content: {}, translations: {} }).success).toBe(true);
    expect(
      draftOf('welcome', { content: {}, translations: { ru: { nameFirst: 'Анна' } } }).success,
    ).toBe(true);
  });

  it('отвергает лишние поля в частях без языка, в текстах и в блоках', () => {
    const id = randomUUID();
    expect(draftOf('welcome', { content: { colour: 'red' }, translations: {} }).success).toBe(
      false,
    );
    expect(
      draftOf('welcome', { content: {}, translations: { ru: { nameThird: 'X' } } }).success,
    ).toBe(false);
    expect(
      draftOf('schedule', { content: { events: [{ id, price: 1 }] }, translations: {} }).success,
    ).toBe(false);
  });

  it('отвергает язык, которого нет у дизайна', () => {
    expect(draftOf('welcome', { content: {}, translations: { de: {} } }).success).toBe(false);
  });

  it('держит лимиты длины, перенос строки в однострочном поле и формат времени и ссылок', () => {
    const id = randomUUID();
    const tooLong = 'а'.repeat(41);
    expect(
      draftOf('welcome', { content: {}, translations: { ru: { nameFirst: tooLong } } }).success,
    ).toBe(false);
    expect(
      draftOf('welcome', { content: {}, translations: { ru: { nameFirst: 'А\nБ' } } }).success,
    ).toBe(false);
    expect(
      draftOf('schedule', { content: { events: [{ id, time: '25:00' }] }, translations: {} })
        .success,
    ).toBe(false);
    for (const url of ['http://example.test', 'javascript:alert(1)', 'ftp://example.test']) {
      expect(
        draftOf('location', { content: { points: [{ id, mapUrl: url }] }, translations: {} })
          .success,
        url,
      ).toBe(false);
    }
    expect(
      draftOf('location', {
        content: { points: [{ id, mapUrl: 'https://example.test/map' }] },
        translations: {},
      }).success,
    ).toBe(true);
  });

  it('картинка события — только из набора дизайна', () => {
    const id = randomUUID();
    const ok = draftOf('schedule', {
      content: { events: [{ id, illustration: 'cake' }] },
      translations: {},
    });
    const none = draftOf('schedule', {
      content: { events: [{ id, illustration: null }] },
      translations: {},
    });
    const bad = draftOf('schedule', {
      content: { events: [{ id, illustration: '/etc/passwd' }] },
      translations: {},
    });
    expect([ok.success, none.success, bad.success]).toEqual([true, true, false]);
  });

  it('не больше max блоков и фото, id блоков и фото без повторов', () => {
    const many = Array.from({ length: 16 }, () => ({ id: randomUUID() }));
    expect(draftOf('schedule', { content: { events: many }, translations: {} }).success).toBe(
      false,
    );
    expect(
      draftOf('schedule', { content: { events: many.slice(0, 15) }, translations: {} }).success,
    ).toBe(true);
    const id = randomUUID();
    expect(
      draftOf('schedule', { content: { events: [{ id }, { id }] }, translations: {} }).success,
    ).toBe(false);
    const photos = Array.from({ length: 7 }, () => randomUUID());
    expect(draftOf('dressCode', { content: { forHer: photos }, translations: {} }).success).toBe(
      false,
    );
    expect(
      draftOf('dressCode', { content: { forHer: [photos[0], photos[0]] }, translations: {} })
        .success,
    ).toBe(false);
  });

  it('тексты блока, которого нет, отвергаются', () => {
    const result = draftOf('schedule', {
      content: { events: [{ id: randomUUID() }] },
      translations: { ru: { events: { [randomUUID()]: { title: 'Лишний' } } } },
    });
    expect(result.success).toBe(false);
  });
});

describe('проверка перед публикацией', () => {
  it('полное наполнение проходит', () => {
    expect(findPublishIssues(dolceVitaSchema, fullDraft(), LOCALES)).toEqual([]);
  });

  it('пустой сайт: имена на каждом языке, хотя бы одно событие и одна точка', () => {
    const issues = findPublishIssues(dolceVitaSchema, {}, LOCALES);
    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ section: 'welcome', field: 'nameFirst', locale: 'ru' }),
        expect.objectContaining({ section: 'welcome', field: 'nameFirst', locale: 'en' }),
        expect.objectContaining({ section: 'schedule', fieldLabel: 'События: нужно хотя бы 1' }),
        expect.objectContaining({
          section: 'location',
          fieldLabel: 'Точки на карте: нужно хотя бы 1',
        }),
      ]),
    );
    // дресс-код и пожелания необязательны
    expect(issues.some((issue) => ['dressCode', 'wishes', 'meta'].includes(issue.section))).toBe(
      false,
    );
  });

  it('каждый блок нужно перевести на каждый язык: называет раздел, блок, поле и язык', () => {
    const sections = fullDraft(3);
    const schedule = sections.schedule!;
    const third = (schedule.content.events as { id: string }[])[2]!.id;
    delete (schedule.translations.en!.events as Record<string, unknown>)[third];

    expect(findPublishIssues(dolceVitaSchema, sections, LOCALES)).toEqual([
      {
        section: 'schedule',
        sectionLabel: 'Расписание',
        item: 3,
        itemId: third,
        field: 'title',
        fieldLabel: 'Название',
        locale: 'en',
      },
    ]);
  });

  it('обязательное поле без языка (время события) — без отметки языка', () => {
    const sections = fullDraft(1);
    const event = (sections.schedule!.content.events as Record<string, unknown>[])[0]!;
    event.time = '';
    const issues = findPublishIssues(dolceVitaSchema, sections, LOCALES);
    expect(issues).toEqual([expect.objectContaining({ field: 'time', item: 1 })]);
    expect(issues[0]!.locale).toBeUndefined();
  });

  it('пожелание без текста не публикуется, без заголовка — публикуется', () => {
    const sections = fullDraft();
    const id = randomUUID();
    sections.wishes = {
      content: { items: [{ id }] },
      translations: {
        ru: { items: { [id]: { title: 'Цветы' } } },
        en: { items: { [id]: { text: 'Flowers' } } },
      },
    };
    expect(findPublishIssues(dolceVitaSchema, sections, LOCALES)).toEqual([
      expect.objectContaining({ section: 'wishes', item: 1, field: 'text', locale: 'ru' }),
    ]);
  });
});

describe('наполнение для сайта', () => {
  it('перестановка блоков не теряет переводы: порядок — из частей без языка', () => {
    const sections = fullDraft(3);
    const events = sections.schedule!.content.events as { id: string }[];
    const before = resolveContent(dolceVitaSchema, sections, 'en').schedule!.events as {
      id: string;
      title: string;
    }[];
    sections.schedule!.content.events = [...events].reverse();
    const after = resolveContent(dolceVitaSchema, sections, 'en').schedule!.events as {
      id: string;
      title: string;
    }[];

    expect(after.map((item) => item.id)).toEqual(before.map((item) => item.id).reverse());
    expect(after.map((item) => item.title)).toEqual(before.map((item) => item.title).reverse());
  });

  it('пустое — пустая строка, null или пустой список; результат проходит проверку сайта', () => {
    const content = resolveContent(dolceVitaSchema, fullDraft(1), 'ru');
    expect(content.dressCode).toEqual({
      mood: '',
      text: '',
      palette: null,
      forHer: [],
      forHim: [],
    });
    expect(content.wishes).toEqual({ items: [] });
    expect((content.schedule!.events as Record<string, unknown>[])[0]).toMatchObject({
      text: '',
      illustration: 'cake',
    });
    expect(resolvedContentSchema(dolceVitaSchema).safeParse(content).success).toBe(true);
  });

  it('удалённое из схемы поле старого снимка игнорируется', () => {
    const sections = fullDraft(1);
    sections.welcome!.content = { oldField: 'x' };
    expect(resolveContent(dolceVitaSchema, sections, 'ru').welcome).not.toHaveProperty('oldField');
  });

  it('тип наполнения выводится из схемы', () => {
    expectTypeOf<DolceVitaContent['schedule']['events'][number]['time']>().toEqualTypeOf<string>();
    expectTypeOf<DolceVitaContent['dressCode']['palette']>().toEqualTypeOf<string | null>();
    expectTypeOf<DolceVitaContent['dressCode']['forHer']>().toEqualTypeOf<string[]>();
    expectTypeOf<DolceVitaContent['schedule']['events'][number]['illustration']>().toEqualTypeOf<
      | 'coupe'
      | 'rings'
      | 'flutes'
      | 'lemons'
      | 'hydrangea'
      | 'bow'
      | 'cake'
      | 'bouquet'
      | 'glasses'
      | null
    >();
  });

  it('собирает id всех фото наполнения', () => {
    const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()];
    const point = randomUUID();
    const ids = collectMediaIds(dolceVitaSchema, {
      dressCode: { content: { palette: a, forHer: [b] } },
      location: { content: { points: [{ id: point, photo: c.toUpperCase() }] } },
    });
    expect([...ids].sort()).toEqual([a, b, c].sort());
  });
});
