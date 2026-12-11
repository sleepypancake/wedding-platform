import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Household, ResponsesOverview } from '@wedding/contracts';
import { readSheet } from 'read-excel-file/universal-single-thread';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultWedding, json, meAs, renderAt, stubApi, WEDDING_ID } from '@/test-utils';

const API = `/api/weddings/${WEDDING_ID}`;
const ME = 'GET /api/auth/me';
const LIST = `GET ${API}/households`;
const RESPONSES = `GET ${API}/responses`;

const households: Household[] = [
  {
    id: 'h1',
    name: 'Петровы',
    contactEmail: 'family@example.test',
    contactPhone: '+000 00 000-00-01',
    notes: null,
    locale: null,
    guests: [
      {
        id: 'g1',
        householdId: 'h1',
        firstName: '=1+1',
        lastName: 'Петров',
        isChild: false,
        plusOneAllowed: false,
        notes: '@SUM(A1)',
      },
      {
        id: 'g2',
        householdId: 'h1',
        firstName: 'Саша',
        lastName: null,
        isChild: true,
        plusOneAllowed: false,
        notes: null,
      },
    ],
  },
];

const overview: ResponsesOverview = {
  summary: {
    invitedGuests: 3,
    acceptedGuests: 1,
    declinedGuests: 1,
    noResponseGuests: 1,
    plusOnes: 0,
  },
  questions: [],
  households: [
    {
      invitationId: 'i1',
      householdId: 'h1',
      householdName: 'Петровы',
      status: 'RESPONDED',
      submittedAt: '2026-12-09T10:00:00.000Z',
      membersChanged: false,
      guests: [
        {
          guestId: 'g1',
          firstName: 'Иван',
          lastName: null,
          isChild: false,
          attendance: 'ACCEPTED',
          plusOneAllowed: false,
          plusOne: false,
          plusOneName: null,
        },
        {
          guestId: 'g2',
          firstName: 'Саша',
          lastName: null,
          isChild: true,
          attendance: 'DECLINED',
          plusOneAllowed: false,
          plusOne: false,
          plusOneName: null,
        },
        {
          guestId: 'g3',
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

type Saved = { name: string; blob: Blob };
let saved: Saved[] = [];

beforeEach(() => {
  saved = [];
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: vi.fn((blob: Blob) => {
        saved.push({ name: '', blob });
        return 'blob:test';
      }),
      revokeObjectURL: vi.fn(),
    }),
  );
  // имя файла берётся из атрибута download у ссылки, на которую «нажали»
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    const last = saved.at(-1);
    if (last) last.name = this.download;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const text = async (blob: Blob) =>
  new TextDecoder('utf-8', { ignoreBOM: true }).decode(await blob.arrayBuffer());

describe('Выгрузка гостей', () => {
  const open = (permissions?: string[]) => {
    const me = meAs('PLANNER');
    if (permissions) me.weddings[0]!.permissions = permissions as never;
    stubApi({ [ME]: json(me), [LIST]: json(households) });
    renderAt(`/weddings/${WEDDING_ID}/guests`);
  };

  it('окно напоминает о личных данных и предлагает формат', async () => {
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Выгрузить' }));
    const dialog = await screen.findByRole('dialog');

    expect(within(dialog).getByText(/личные данные гостей/)).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: /Excel \(XLSX\)/ })).toBeChecked();
    expect(within(dialog).getByRole('radio', { name: /CSV/ })).not.toBeChecked();
  });

  it('CSV: имя файла с названием свадьбы и датой, формулы защищены, телефон цел', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Выгрузить' }));
    const dialog = await screen.findByRole('dialog');

    fireEvent.click(within(dialog).getByRole('radio', { name: /CSV/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Скачать' }));

    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.name).toMatch(/^Тестовая свадьба — Гости — \d{4}-\d{2}-\d{2}\.csv$/);
    const csv = await text(saved[0]!.blob);
    expect(csv.startsWith('﻿Семья;Имя;')).toBe(true);
    expect(csv).toContain(
      "Петровы;'=1+1;Петров;;;family@example.test;+000 00 000-00-01;;'@SUM(A1);",
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('XLSX: формулы остаются текстом, телефон — строкой', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Выгрузить' }));
    const dialog = await screen.findByRole('dialog');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Скачать' }));

    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.name).toMatch(/\.xlsx$/);
    const rows = await readSheet(new Uint8Array(await saved[0]!.blob.arrayBuffer()), 1, {
      parseNumber: (value: string) => value,
    });
    expect(rows[1]).toEqual(expect.arrayContaining(['=1+1', '@SUM(A1)', '+000 00 000-00-01']));
  });

  it('смотрящему без права править доступна выгрузка, но не импорт', async () => {
    open(['wedding.view', 'guests.view']);

    expect(await screen.findByRole('button', { name: 'Выгрузить' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Импорт' })).not.toBeInTheDocument();
  });

  it('без гостей выгружать нечего: кнопки нет', async () => {
    stubApi({ [ME]: json(meAs('PLANNER')), [LIST]: json([]) });
    renderAt(`/weddings/${WEDDING_ID}/guests`);

    expect(await screen.findByText('Гостей пока нет')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Выгрузить' })).not.toBeInTheDocument();
  });

  it('Отмена закрывает окно, ничего не скачав', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Выгрузить' }));
    const dialog = await screen.findByRole('dialog');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(saved).toHaveLength(0);
  });
});

describe('Выгрузка ответов', () => {
  const open = (data = overview) => {
    stubApi({
      [ME]: json(meAs('PLANNER')),
      [`GET ${API}`]: json(defaultWedding),
      [RESPONSES]: json(data),
    });
    renderAt(`/weddings/${WEDDING_ID}/responses`);
  };

  it('XLSX: лист «Ответы» и лист «Сводка» с теми же числами, что на странице', async () => {
    open();
    const summary = await screen.findByLabelText('Сводка');
    const onPage = within(summary)
      .getAllByText(/./, { selector: 'dt' })
      .map((term) => [term.textContent, term.nextElementSibling?.textContent]);

    fireEvent.click(await screen.findByRole('button', { name: 'Выгрузить' }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Скачать' }),
    );
    await waitFor(() => expect(saved).toHaveLength(1));

    expect(saved[0]!.name).toMatch(/^Тестовая свадьба — Ответы — .*\.xlsx$/);
    const bytes = new Uint8Array(await saved[0]!.blob.arrayBuffer());
    const sheet = await readSheet(bytes, 'Сводка', { parseNumber: (value: string) => value });
    expect(sheet.slice(1)).toEqual(onPage);
    const answers = await readSheet(bytes, 'Ответы', { parseNumber: (value: string) => value });
    expect(answers.map((row) => row[3])).toEqual(['Ответ', 'придёт', 'не придёт', 'не ответил']);
  });

  it('CSV без сводки, только ответы', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Выгрузить' }));
    const dialog = await screen.findByRole('dialog');

    fireEvent.click(within(dialog).getByRole('radio', { name: /CSV/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Скачать' }));

    await waitFor(() => expect(saved).toHaveLength(1));
    const csv = await text(saved[0]!.blob);
    expect(csv).toContain(
      'Семья;Гость;Ребёнок;Ответ;+1;Имя спутника;Состояние приглашения;Дата ответа',
    );
    expect(csv).not.toContain('Показатель');
  });

  it('нет приглашений — кнопки выгрузки нет', async () => {
    open({ ...overview, households: [] });

    expect(await screen.findByText(/Приглашений пока нет/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Выгрузить' })).not.toBeInTheDocument();
  });
});
