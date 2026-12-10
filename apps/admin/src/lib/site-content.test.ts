import { dolceVitaSchema, type RepeatField, type SectionDraft } from '@wedding/contracts';
import { describe, expect, it, vi } from 'vitest';
import {
  addItem,
  draftErrors,
  emptyItem,
  errorKey,
  issueText,
  itemsOf,
  itemSummary,
  lacksTranslation,
  moveItem,
  publishStateText,
  removeItem,
  sectionSummary,
  setFieldValue,
  setItemValue,
  uploadContentMedia,
} from './site-content';

const schedule = dolceVitaSchema.sections[1];
const events = schedule.fields[1] as RepeatField;
const [time, title] = events.fields;
const welcome = dolceVitaSchema.sections[0];
const nameFirst = welcome.fields[0];

const ID_1 = '11111111-1111-4111-8111-111111111111';
const ID_2 = '22222222-2222-4222-8222-222222222222';
const empty: SectionDraft = { content: {}, translations: {} };

const twoEvents = (): SectionDraft => {
  let draft = addItem(empty, events, emptyItem(events, ID_1));
  draft = addItem(draft, events, emptyItem(events, ID_2));
  draft = setItemValue(draft, events, ID_1, time!, 'ru', '16:00');
  draft = setItemValue(draft, events, ID_1, title!, 'ru', 'Церемония');
  draft = setItemValue(draft, events, ID_2, title!, 'ru', 'Ужин');
  draft = setItemValue(draft, events, ID_2, title!, 'en', 'Dinner');
  return draft;
};

describe('черновик раздела', () => {
  it('текст пишется в перевод языка, общее поле — в части без языка', () => {
    const draft = twoEvents();
    expect(draft.content.events).toEqual([
      { id: ID_1, time: '16:00', illustration: null },
      { id: ID_2, time: '', illustration: null },
    ]);
    expect(draft.translations.ru).toEqual({
      events: { [ID_1]: { title: 'Церемония' }, [ID_2]: { title: 'Ужин' } },
    });
    expect(setFieldValue(empty, nameFirst, 'hy', 'Աննա').translations).toEqual({
      hy: { nameFirst: 'Աննա' },
    });
  });

  it('удаление блока убирает его тексты на всех языках', () => {
    const draft = removeItem(twoEvents(), events, ID_2);
    expect(itemsOf(draft, events).map(({ id }) => id)).toEqual([ID_1]);
    expect(draft.translations.en).toEqual({ events: {} });
    expect(Object.keys(draft.translations.ru!.events as object)).toEqual([ID_1]);
  });

  it('перестановка меняет порядок, выход за края ничего не делает', () => {
    const draft = twoEvents();
    expect(itemsOf(moveItem(draft, events, 1, 0), events).map(({ id }) => id)).toEqual([
      ID_2,
      ID_1,
    ]);
    expect(moveItem(draft, events, 0, -1)).toBe(draft);
    expect(moveItem(draft, events, 1, 2)).toBe(draft);
  });

  it('краткий вид блока: «16:00 · Церемония», без текстов — «Событие N», без перевода — с основного', () => {
    const draft = twoEvents();
    const [first, second] = itemsOf(draft, events);
    expect(itemSummary(draft, events, first!, 0, 'ru', 'ru')).toBe('16:00 · Церемония');
    expect(itemSummary(draft, events, first!, 0, 'en', 'ru')).toBe('16:00 · Церемония');
    expect(itemSummary(draft, events, second!, 1, 'en', 'ru')).toBe('Dinner');
    const blank = addItem(empty, events, emptyItem(events, ID_1));
    expect(itemSummary(blank, events, itemsOf(blank, events)[0]!, 0, 'ru', 'ru')).toBe('Событие 1');
  });

  it('«нет перевода» — есть текст на основном языке и нет ни одного на этом', () => {
    const draft = twoEvents();
    const [first, second] = itemsOf(draft, events);
    expect(lacksTranslation(draft, events, first!, 'en', 'ru')).toBe(true);
    expect(lacksTranslation(draft, events, second!, 'en', 'ru')).toBe(false);
    expect(lacksTranslation(draft, events, first!, 'ru', 'ru')).toBe(false);
  });

  it('сводка раздела: число блоков или заполненных полей', () => {
    expect(sectionSummary(schedule, twoEvents())).toBe('События: 2 из 15');
    expect(sectionSummary(welcome, empty)).toBe('Не заполнено');
    expect(sectionSummary(welcome, setFieldValue(empty, nameFirst, 'ru', 'Анна'))).toBe(
      'Заполнено полей: 1 из 4',
    );
  });
});

describe('ошибки черновика по полям', () => {
  it('лимит текста и формат времени — у своих полей и языков', () => {
    let draft = twoEvents();
    draft = setItemValue(draft, events, ID_2, time!, 'ru', '25:00');
    draft = setItemValue(draft, events, ID_1, title!, 'en', 'x'.repeat(61));
    const errors = draftErrors(schedule, draft, dolceVitaSchema.locales);
    expect(errors[errorKey(null, `events.${ID_2}.time`)]).toBe('Время в виде ЧЧ:ММ');
    expect(errors[errorKey('en', `events.${ID_1}.title`)]).toBe('Не длиннее 60 символов');
    expect(Object.keys(errors)).toHaveLength(2);
  });

  it('правильный черновик — без ошибок', () => {
    expect(draftErrors(schedule, twoEvents(), dolceVitaSchema.locales)).toEqual({});
  });
});

describe('подписи', () => {
  it('строка публикации', () => {
    const base = {
      id: ID_1,
      frontendKey: 'dolce-vita',
      languages: ['ru'],
      siteUrl: null,
      publicationCount: 1,
      sections: [],
    };
    expect(
      publishStateText({
        ...base,
        status: 'DRAFT',
        lastPublishedAt: null,
        hasUnpublishedChanges: true,
      }),
    ).toBe('Не опубликован');
    expect(
      publishStateText({
        ...base,
        status: 'PUBLISHED',
        lastPublishedAt: '2026-12-10T10:00:00.000Z',
        hasUnpublishedChanges: false,
      }),
    ).toBe('Опубликован 10 декабря');
    expect(
      publishStateText({
        ...base,
        status: 'PUBLISHED',
        lastPublishedAt: '2026-12-10T10:00:00.000Z',
        hasUnpublishedChanges: true,
      }),
    ).toBe('Есть неопубликованные изменения');
  });

  it('незаполненное: «раздел · блок · поле · язык»', () => {
    expect(
      issueText({
        section: 'schedule',
        sectionLabel: 'Расписание',
        item: 3,
        itemId: ID_1,
        field: 'title',
        fieldLabel: 'Название',
        locale: 'hy',
      }),
    ).toBe('Расписание · блок 3 · Название · армянский');
  });
});

describe('загрузка фото наполнения', () => {
  const file = new Blob(['x'], { type: 'image/jpeg' });

  it('файл уходит телом запроса на маршрут сайта свадьбы', async () => {
    const transport = vi.fn(async () => ({
      status: 201,
      json: async () => ({ id: ID_1, width: 10, height: 10 }),
    }));
    const result = await uploadContentMedia(ID_2, file, () => undefined, transport);
    expect(result).toEqual({ kind: 'ok', data: { id: ID_1, width: 10, height: 10 } });
    expect(transport).toHaveBeenCalledWith(
      expect.objectContaining({
        url: `/api/weddings/${ID_2}/website/media`,
        headers: { 'content-type': 'image/jpeg' },
        body: file,
      }),
    );
  });

  it.each([
    [413, 'too-large'],
    [422, 'unsupported'],
    [409, 'conflict'],
  ])('ответ %i — понятная ошибка (%s)', async (status, kind) => {
    const transport = vi.fn(async () => ({ status, json: async () => ({}) }));
    expect(await uploadContentMedia(ID_2, file, () => undefined, transport)).toEqual({ kind });
  });

  it('нет связи — network-error', async () => {
    const transport = vi.fn(() => Promise.reject(new Error('offline')));
    expect(await uploadContentMedia(ID_2, file, () => undefined, transport)).toEqual({
      kind: 'network-error',
    });
  });
});
