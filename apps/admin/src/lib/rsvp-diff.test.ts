import type { GuestResponse, RsvpHistoryEntry } from '@wedding/contracts';
import { RSVP_HISTORY_LIMIT } from '@wedding/contracts';
import { describe, expect, it } from 'vitest';
import {
  DELETED_GUEST,
  DELETED_QUESTION,
  authorLabel,
  describeHistory,
  diffVersions,
  historyTruncated,
  type HistoryContext,
} from '@/lib/rsvp-diff';

const ANNA = '11111111-1111-4111-8111-111111111111';
const IVAN = '22222222-2222-4222-8222-222222222222';
const GONE = '99999999-9999-4999-8999-999999999999';
const Q_FOOD = '33333333-3333-4333-8333-333333333333';
const Q_SONG = '44444444-4444-4444-8444-444444444444';
const Q_OLD = '55555555-5555-4555-8555-555555555555';
const Q_GONE = '66666666-6666-4666-8666-666666666666';

const context: HistoryContext = {
  guests: [
    {
      guestId: ANNA,
      firstName: 'Анна',
      lastName: 'Смирнова',
      isChild: false,
      attendance: 'ACCEPTED',
      plusOneAllowed: true,
      plusOne: false,
      plusOneName: null,
    },
    {
      guestId: IVAN,
      firstName: 'Иван',
      lastName: null,
      isChild: true,
      attendance: 'DECLINED',
      plusOneAllowed: false,
      plusOne: false,
      plusOneName: null,
    },
  ],
  questions: [
    {
      id: Q_FOOD,
      type: 'SINGLE_CHOICE',
      scope: 'GUEST',
      label: { ru: 'Что вы едите?', en: 'Food' },
      isRequired: true,
      isActive: true,
      options: [
        { value: 'meat', label: { ru: 'Мясо' } },
        { value: 'fish', label: { ru: 'Рыба' } },
      ],
    },
    {
      id: Q_SONG,
      type: 'TEXT',
      scope: 'HOUSEHOLD',
      label: { ru: 'Песня' },
      isRequired: false,
      isActive: true,
      options: [],
    },
    {
      id: Q_OLD,
      type: 'BOOLEAN',
      scope: 'HOUSEHOLD',
      label: { ru: 'Нужен трансфер' },
      isRequired: false,
      isActive: false,
      options: [],
    },
  ],
  languages: ['ru', 'en'],
};

const version = (over: Partial<GuestResponse> = {}): GuestResponse => ({
  submittedAt: '2026-12-09T10:00:00.000Z',
  guests: [
    { guestId: ANNA, attendance: 'ACCEPTED', plusOne: false, plusOneName: null },
    { guestId: IVAN, attendance: 'DECLINED', plusOne: false, plusOneName: null },
  ],
  answers: [{ questionId: Q_FOOD, guestId: ANNA, value: 'meat' }],
  ...over,
});

const entry = (
  id: string,
  snapshot: GuestResponse,
  over: Partial<RsvpHistoryEntry> = {},
): RsvpHistoryEntry => ({
  id,
  createdAt: '2026-12-09T10:00:00.000Z',
  source: 'GUEST',
  author: null,
  snapshot,
  ...over,
});

describe('authorLabel', () => {
  it.each([
    [{ source: 'GUEST', author: null }, 'Гость по ссылке'],
    [{ source: 'ADMIN', author: 'planner@example.test' }, 'planner@example.test'],
    [{ source: 'ADMIN', author: null }, 'Участник удалён'],
    [{ source: null, author: null }, 'До появления истории'],
  ] as const)('%o → «%s»', (input, expected) => {
    expect(authorLabel(input)).toBe(expected);
  });
});

describe('diffVersions', () => {
  it('первая версия — ответ целиком, без стрелок', () => {
    const first = version({
      guests: [
        { guestId: ANNA, attendance: 'ACCEPTED', plusOne: true, plusOneName: 'Олег' },
        { guestId: IVAN, attendance: 'DECLINED', plusOne: false, plusOneName: null },
      ],
      answers: [
        { questionId: Q_FOOD, guestId: ANNA, value: 'fish' },
        { questionId: Q_SONG, guestId: null, value: 'Вальс' },
      ],
    });

    expect(diffVersions(null, first, context)).toEqual([
      'Анна Смирнова: придёт, «+1»: Олег',
      'Иван: не придёт',
      'Что вы едите? — Анна Смирнова: Рыба',
      'Песня: Вальс',
    ]);
  });

  it('присутствие: было → стало', () => {
    const next = version({
      guests: [
        { guestId: ANNA, attendance: 'DECLINED', plusOne: false, plusOneName: null },
        { guestId: IVAN, attendance: 'DECLINED', plusOne: false, plusOneName: null },
      ],
    });

    expect(diffVersions(version(), next, context)).toEqual(['Анна Смирнова: придёт → не придёт']);
  });

  it('«+1»: добавлен с именем, имя спутника изменилось, убран', () => {
    const withPlusOne = (plusOne: boolean, plusOneName: string | null) =>
      version({
        guests: [
          { guestId: ANNA, attendance: 'ACCEPTED', plusOne, plusOneName },
          { guestId: IVAN, attendance: 'DECLINED', plusOne: false, plusOneName: null },
        ],
      });

    expect(diffVersions(withPlusOne(false, null), withPlusOne(true, 'Олег'), context)).toEqual([
      'Анна Смирнова: добавлен «+1»: Олег',
    ]);
    expect(diffVersions(withPlusOne(true, 'Олег'), withPlusOne(true, 'Лев'), context)).toEqual([
      'Анна Смирнова: имя спутника Олег → Лев',
    ]);
    expect(diffVersions(withPlusOne(true, null), withPlusOne(true, 'Лев'), context)).toEqual([
      'Анна Смирнова: имя спутника не указано → Лев',
    ]);
    expect(diffVersions(withPlusOne(true, 'Лев'), withPlusOne(false, null), context)).toEqual([
      'Анна Смирнова: убран «+1»',
    ]);
  });

  it('ответы на вопросы: изменён, добавлен, стёрт — названия вариантов, а не значения', () => {
    const previous = version({
      answers: [
        { questionId: Q_FOOD, guestId: ANNA, value: 'meat' },
        { questionId: Q_SONG, guestId: null, value: 'Вальс' },
      ],
    });
    const next = version({
      answers: [
        { questionId: Q_OLD, guestId: null, value: true },
        { questionId: Q_FOOD, guestId: ANNA, value: 'fish' },
      ],
    });

    expect(diffVersions(previous, next, context)).toEqual([
      'Что вы едите? — Анна Смирнова: Мясо → Рыба',
      'Песня: Вальс → нет ответа',
      'Нужен трансфер (вопрос выключен): нет ответа → Да',
    ]);
  });

  it('удалённый гость и удалённый вопрос подписываются явно', () => {
    const previous = version({
      guests: [{ guestId: GONE, attendance: 'ACCEPTED', plusOne: false, plusOneName: null }],
      answers: [{ questionId: Q_GONE, guestId: null, value: ['a', 'b'] }],
    });
    const next = version({ guests: [], answers: [] });

    expect(diffVersions(previous, next, context)).toEqual([
      `${DELETED_GUEST}: придёт → нет ответа`,
      `${DELETED_QUESTION}: a, b → нет ответа`,
    ]);
  });

  it('одинаковые версии — изменений нет', () => {
    expect(diffVersions(version(), version(), context)).toEqual([]);
  });
});

describe('describeHistory', () => {
  it('каждая версия сравнивается с предыдущей по времени; последняя в списке — первая', () => {
    const first = version();
    const second = version({ answers: [{ questionId: Q_FOOD, guestId: ANNA, value: 'fish' }] });
    const items = describeHistory(
      [
        entry('e2', second, { source: 'ADMIN', author: 'couple@example.test' }),
        entry('e1', first),
      ],
      context,
    );

    expect(items).toEqual([
      {
        id: 'e2',
        createdAt: '2026-12-09T10:00:00.000Z',
        author: 'couple@example.test',
        first: false,
        changes: ['Что вы едите? — Анна Смирнова: Мясо → Рыба'],
      },
      expect.objectContaining({ id: 'e1', author: 'Гость по ссылке', first: true }),
    ]);
  });

  it('версия без отличий подписывается «без изменений»', () => {
    const items = describeHistory(
      [entry('e2', version(), { source: null }), entry('e1', version())],
      context,
    );

    expect(items[0]).toMatchObject({
      author: 'До появления истории',
      changes: ['Ответ сохранён без изменений'],
    });
  });

  it('при пределе показа ранние версии скрыты', () => {
    const many = Array.from({ length: RSVP_HISTORY_LIMIT }, (_, index) =>
      entry(`e${index}`, version()),
    );

    expect(historyTruncated(many)).toBe(true);
    expect(historyTruncated(many.slice(1))).toBe(false);
  });
});
