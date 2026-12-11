import type { Household, ResponsesOverview } from '@wedding/contracts';
import { parseImportRow } from '@wedding/contracts';
import { describe, expect, it } from 'vitest';
import { guessMapping, toImportRows } from '@/lib/guest-import/columns';
import { readTable } from '@/lib/guest-import/read-table';
import { buildCsv } from '@/lib/table-file';
import { guestRows } from './guests';
import { responseRows, summaryRows } from './responses';

const guest = (
  id: string,
  firstName: string,
  extra: Partial<Household['guests'][number]> = {},
): Household['guests'][number] => ({
  id,
  householdId: 'h',
  firstName,
  lastName: null,
  isChild: false,
  plusOneAllowed: false,
  notes: null,
  ...extra,
});

const family = (
  name: string,
  guests: Household['guests'],
  extra: Partial<Household> = {},
): Household => ({
  id: name,
  name,
  contactEmail: null,
  contactPhone: null,
  notes: null,
  locale: null,
  guests,
  ...extra,
});

describe('выгрузка гостей: строки', () => {
  const households = [
    family(
      'Петровы',
      [
        guest('g1', 'Иван', { lastName: 'Петров', notes: 'без орехов, "строго"' }),
        guest('g2', 'Саша', { isChild: true }),
      ],
      {
        contactEmail: 'family@example.test',
        contactPhone: '+000 00 000-00-01',
        locale: 'ru',
        notes: 'стол\nу окна',
      },
    ),
    family('Анна Лопатина', [guest('g3', 'Анна', { lastName: 'Лопатина', plusOneAllowed: true })]),
    family('Особая семья', [guest('g4', 'Олег')]),
  ];

  it('заголовки те же, что у шаблона импорта', () => {
    expect(guestRows(households)[0]).toEqual([
      'Семья',
      'Имя',
      'Фамилия',
      'Ребёнок',
      '+1',
      'Email',
      'Телефон',
      'Язык',
      'Заметки гостя',
      'Заметки семьи',
    ]);
  });

  it('строка на человека; контакты семьи в каждой строке; одиночный гость без названия семьи', () => {
    expect(guestRows(households).slice(1)).toEqual([
      [
        'Петровы',
        'Иван',
        'Петров',
        '',
        '',
        'family@example.test',
        '+000 00 000-00-01',
        'ru',
        'без орехов, "строго"',
        'стол\nу окна',
      ],
      [
        'Петровы',
        'Саша',
        '',
        'да',
        '',
        'family@example.test',
        '+000 00 000-00-01',
        'ru',
        '',
        'стол\nу окна',
      ],
      ['', 'Анна', 'Лопатина', '', 'да', '', '', '', '', ''],
      // семья с собственным названием остаётся семьёй, даже когда в ней один человек
      ['Особая семья', 'Олег', '', '', '', '', '', '', '', ''],
    ]);
  });

  it('пустой список — только заголовки', () => {
    expect(guestRows([])).toHaveLength(1);
  });

  it('ссылок и токенов приглашений в выгрузке нет', () => {
    const text = JSON.stringify(guestRows(households)).toLowerCase();

    expect(text).not.toContain('token');
    expect(text).not.toContain('http');
  });

  it('выгруженный CSV читается импортом: те же люди, семьи и отметки', async () => {
    const table = await readTable(new File([buildCsv(guestRows(households))], 'гости.csv'));
    const rows = toImportRows(table, guessMapping(table.headers));
    const parsed = rows.map((row) => parseImportRow(row, ['ru']));

    expect(parsed.every((check) => check.kind === 'ok')).toBe(true);
    expect(
      parsed
        .map((check) => (check.kind === 'ok' ? check.value : null))
        .map((value) => ({
          household: value?.household,
          name: [value?.firstName, value?.lastName].filter(Boolean).join(' '),
          child: value?.isChild,
          plusOne: value?.plusOne,
          phone: value?.phone,
          notes: value?.guestNotes,
          familyNotes: value?.householdNotes,
        })),
    ).toEqual([
      {
        household: 'Петровы',
        name: 'Иван Петров',
        child: false,
        plusOne: false,
        phone: '+000 00 000-00-01',
        notes: 'без орехов, "строго"',
        familyNotes: 'стол\nу окна',
      },
      {
        household: 'Петровы',
        name: 'Саша',
        child: true,
        plusOne: false,
        phone: '+000 00 000-00-01',
        notes: null,
        familyNotes: 'стол\nу окна',
      },
      {
        household: null,
        name: 'Анна Лопатина',
        child: false,
        plusOne: true,
        phone: null,
        notes: null,
        familyNotes: null,
      },
      {
        household: 'Особая семья',
        name: 'Олег',
        child: false,
        plusOne: false,
        phone: null,
        notes: null,
        familyNotes: null,
      },
    ]);
  });
});

const Q_DIET = '33333333-3333-4333-8333-333333333333';
const Q_SONG = '44444444-4444-4444-8444-444444444444';
const Q_OLD = '55555555-5555-4555-8555-555555555555';
const Q_AGE = '66666666-6666-4666-8666-666666666666';

const overview: ResponsesOverview = {
  summary: {
    invitedGuests: 4,
    acceptedGuests: 2,
    declinedGuests: 1,
    noResponseGuests: 1,
    plusOnes: 1,
  },
  questions: [
    {
      id: Q_DIET,
      type: 'SINGLE_CHOICE',
      scope: 'GUEST',
      label: { ru: 'Что вы едите?' },
      isRequired: true,
      isActive: true,
      options: [{ value: 'fish', label: { ru: 'Рыба' } }],
    },
    {
      id: Q_SONG,
      type: 'MULTIPLE_CHOICE',
      scope: 'HOUSEHOLD',
      label: { ru: 'Музыка' },
      isRequired: false,
      isActive: true,
      options: [
        { value: 'rock', label: { ru: 'Рок' } },
        { value: 'pop', label: { ru: 'Поп' } },
      ],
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
    {
      id: Q_AGE,
      type: 'NUMBER',
      scope: 'GUEST',
      label: { ru: 'Возраст' },
      isRequired: false,
      isActive: false,
      options: [],
    },
  ],
  households: [
    {
      invitationId: 'i1',
      householdId: 'h1',
      householdName: 'Семёновы',
      status: 'RESPONDED',
      submittedAt: '2026-12-09T10:00:00.000Z',
      membersChanged: false,
      guests: [
        {
          guestId: 'g1',
          firstName: 'Алёна',
          lastName: 'Семёнова',
          isChild: false,
          attendance: 'ACCEPTED',
          plusOneAllowed: true,
          plusOne: true,
          plusOneName: 'Олег',
        },
        {
          guestId: 'g2',
          firstName: 'Миша',
          lastName: null,
          isChild: true,
          attendance: 'DECLINED',
          plusOneAllowed: false,
          plusOne: false,
          plusOneName: null,
        },
      ],
      answers: [
        { questionId: Q_DIET, guestId: 'g1', value: 'fish' },
        { questionId: Q_SONG, guestId: null, value: ['rock', 'pop'] },
        { questionId: Q_OLD, guestId: null, value: true },
      ],
    },
    {
      invitationId: 'i2',
      householdId: 'h2',
      householdName: 'Белые',
      status: 'SENT',
      submittedAt: null,
      membersChanged: true,
      guests: [
        {
          guestId: 'g4',
          firstName: 'Анна',
          lastName: null,
          isChild: false,
          attendance: null,
          plusOneAllowed: false,
          plusOne: false,
          plusOneName: null,
        },
      ],
      answers: [],
    },
  ],
};

describe('выгрузка ответов: строки', () => {
  const rows = responseRows(overview, ['ru']);

  it('колонки: гость, ответ, спутник, состояние, дата, затем вопросы анкеты', () => {
    expect(rows[0]).toEqual([
      'Семья',
      'Гость',
      'Ребёнок',
      'Ответ',
      '+1',
      'Имя спутника',
      'Состояние приглашения',
      'Дата ответа',
      'Что вы едите?',
      'Музыка (семья)',
      'Нужен трансфер (семья) (вопрос выключен)',
    ]);
  });

  it('выключенный вопрос с ответами выгружается, без ответов — нет', () => {
    expect(rows[0]).toContain('Нужен трансфер (семья) (вопрос выключен)');
    expect(rows[0]!.join('|')).not.toContain('Возраст');
  });

  it('по строке на гостя; ответ семьи повторяется в каждой строке семьи', () => {
    expect(rows).toHaveLength(4);
    expect(rows[1]!.slice(0, 7)).toEqual([
      'Семёновы',
      'Алёна Семёнова',
      '',
      'придёт',
      'да',
      'Олег',
      'Ответили',
    ]);
    expect(rows[1]!.slice(8)).toEqual(['Рыба', 'Рок, Поп', 'Да']);
    expect(rows[2]!.slice(0, 7)).toEqual([
      'Семёновы',
      'Миша',
      'да',
      'не придёт',
      '',
      '',
      'Ответили',
    ]);
    // у Миши нет своего ответа про еду, а ответ семьи тот же
    expect(rows[2]!.slice(8)).toEqual(['', 'Рок, Поп', 'Да']);
  });

  it('не ответивший гость: «не ответил», пустые даты и ответы', () => {
    expect(rows[3]).toEqual([
      'Белые',
      'Анна',
      '',
      'не ответил',
      '',
      '',
      'Отправлено',
      '',
      '',
      '',
      '',
    ]);
  });

  it('дата ответа читаема, как на странице', () => {
    expect(rows[1]![7]).toMatch(/2026/);
  });

  it('без ответов и без вопросов: только базовые колонки', () => {
    const bare = responseRows(
      {
        ...overview,
        questions: [],
        households: overview.households.map((h) => ({ ...h, answers: [] })),
      },
      ['ru'],
    );

    expect(bare[0]).toHaveLength(8);
    expect(bare).toHaveLength(4);
  });

  it('нет приглашений — только заголовки', () => {
    expect(responseRows({ ...overview, households: [] }, ['ru'])).toHaveLength(1);
  });

  it('сводка — те же числа, что на странице', () => {
    expect(summaryRows(overview)).toEqual([
      ['Показатель', 'Значение'],
      ['Приглашено гостей', '4'],
      ['Придут', '2'],
      ['Не придут', '1'],
      ['Не ответили', '1'],
      ['Придут с «+1»', '1'],
    ]);
  });
});
