import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Household, Invitation, MeResponse, Wedding } from '@wedding/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  defaultWedding,
  failure,
  json,
  meAs,
  renderAt,
  stubApi,
  unreachable,
  WEDDING_ID,
} from '@/test-utils';

const API = `/api/weddings/${WEDDING_ID}`;
const PAGE = `/weddings/${WEDDING_ID}/invitations`;
const ME = 'GET /api/auth/me';
const WEDDING = `GET ${API}`;
const HOUSEHOLDS = `GET ${API}/households`;
const INVITATIONS = `GET ${API}/invitations`;
const LINKS = `GET ${API}/invitations/links`;

const guest = (id: string, firstName: string, householdId: string) => ({
  id,
  householdId,
  firstName,
  lastName: null,
  isChild: false,
  plusOneAllowed: false,
  notes: null,
});

const household = (id: string, name: string, guests: string[], locale: string | null = null) => ({
  id,
  name,
  contactEmail: null,
  contactPhone: null,
  notes: null,
  locale,
  guests: guests.map((first, index) => guest(`${id}-g${index}`, first, id)),
});

const SEMENOVY = household('h1', 'Семёновы', ['Алёна', 'Миша']);
const ORLOVY = household('h2', 'Орловы', ['Олег'], 'en');
const EMPTY = household('h3', 'Пустая семья', []);

const invitation = (householdId: string, over: Partial<Invitation> = {}): Invitation => ({
  id: `i-${householdId}`,
  householdId,
  status: 'DRAFT',
  sentAt: null,
  openedAt: null,
  respondedAt: null,
  expiresAt: null,
  createdAt: '2026-12-01T10:00:00.000Z',
  guestIds: [],
  membersChanged: false,
  ...over,
});

const bilingual: Wedding = { ...defaultWedding, languages: ['ru', 'en'] };

function open({
  households = [SEMENOVY, ORLOVY],
  invitations = [],
  wedding = bilingual,
  me = meAs('PLANNER'),
  extra = {},
}: {
  households?: Household[];
  invitations?: Invitation[];
  wedding?: Wedding;
  me?: MeResponse;
  extra?: Parameters<typeof stubApi>[0];
} = {}) {
  const api = stubApi({
    [ME]: json(me),
    [WEDDING]: json(wedding),
    [HOUSEHOLDS]: json(households),
    [INVITATIONS]: json(invitations),
    ...extra,
  });
  renderAt(PAGE);
  return api;
}

const button = (name: string | RegExp) => screen.findByRole('button', { name });

let clipboard: string | null = null;
function stubClipboard(works = true) {
  clipboard = null;
  vi.stubGlobal('navigator', {
    ...navigator,
    clipboard: {
      writeText: (text: string) => {
        if (!works) return Promise.reject(new Error('denied'));
        clipboard = text;
        return Promise.resolve();
      },
    },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Приглашения: состояния страницы', () => {
  it('пока гостей нет, подсказывает, с чего начать', async () => {
    open({ households: [] });

    expect(await screen.findByText(/Сначала добавьте гостей/)).toBeInTheDocument();
  });

  it('когда API недоступен, предлагает повторить', async () => {
    open({ extra: { [INVITATIONS]: unreachable } });

    expect(await screen.findByText('API недоступен')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
  });

  it('вкладки и страницы нет без права на приглашения', async () => {
    const me = meAs('PLANNER');
    const [wedding] = me.weddings;
    open({
      me: {
        ...me,
        weddings: [{ ...wedding!, permissions: ['wedding.view', 'guests.view'] }],
      },
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('Нет доступа');
    expect(screen.queryByRole('link', { name: 'Приглашения' })).not.toBeInTheDocument();
  });

  it('вкладка есть у тех, кто может приглашать', async () => {
    open();

    expect(await screen.findByRole('link', { name: 'Приглашения' })).toBeInTheDocument();
  });

  it('без адреса сайта предупреждает и не даёт копировать ссылки', async () => {
    open({
      wedding: { ...bilingual, siteUrl: null },
      invitations: [invitation('h1'), invitation('h2')],
    });

    expect(await screen.findByText(/Адрес сайта свадьбы не задан/)).toBeInTheDocument();
    expect(await button('Скопировать ссылку: Семёновы')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Скопировать все ссылки' })).toBeDisabled();
  });

  it('семьи без гостей не приглашаются и не показываются', async () => {
    open({ households: [SEMENOVY, EMPTY] });

    await screen.findByRole('heading', { name: 'Семёновы' });
    expect(screen.queryByRole('heading', { name: 'Пустая семья' })).not.toBeInTheDocument();
  });

  it('показывает статус каждой семьи', async () => {
    open({
      invitations: [
        invitation('h1', { status: 'SENT', sentAt: '2026-12-02T10:00:00.000Z' }),
        invitation('h2', { status: 'REVOKED' }),
      ],
      households: [SEMENOVY, ORLOVY, household('h4', 'Белые', ['Анна'])],
    });

    const status = async (name: string) =>
      (await screen.findByRole('heading', { name })).closest('[data-slot="card"]');
    expect(await status('Семёновы')).toHaveTextContent('Отправлено');
    expect(await status('Орловы')).toHaveTextContent('Отозвано');
    expect(await status('Белые')).toHaveTextContent('Приглашения нет');
  });
});

describe('Приглашения: создание', () => {
  it('создаёт приглашения для всех семей без них', async () => {
    const api = open({ invitations: [invitation('h1')] });

    fireEvent.click(await button('Создать приглашения для всех семей'));

    await waitFor(async () => expect(await api.sent(`POST ${API}/invitations`)).toEqual({}));
  });

  it('кнопка «для всех» пропадает, когда у всех есть приглашения', async () => {
    open({ invitations: [invitation('h1'), invitation('h2')] });

    await screen.findByRole('heading', { name: 'Семёновы' });
    expect(
      screen.queryByRole('button', { name: 'Создать приглашения для всех семей' }),
    ).not.toBeInTheDocument();
  });

  it('создаёт приглашение одной семье', async () => {
    const api = open({ invitations: [invitation('h1')] });

    fireEvent.click(await button('Создать приглашение: Орловы'));

    await waitFor(async () =>
      expect(await api.sent(`POST ${API}/invitations`)).toEqual({ householdId: 'h2' }),
    );
  });
});

describe('Приглашения: ссылки', () => {
  it('копирует ссылку семьи и подтверждает это', async () => {
    stubClipboard();
    open({
      invitations: [invitation('h1')],
      extra: {
        [`GET ${API}/invitations/i-h1/link`]: json({
          url: 'https://wedding.example.test/ru/invite#tok',
        }),
      },
    });

    fireEvent.click(await button('Скопировать ссылку: Семёновы'));

    expect(await screen.findByText('Ссылка скопирована: Семёновы')).toBeInTheDocument();
    expect(clipboard).toBe('https://wedding.example.test/ru/invite#tok');
  });

  it('если буфер недоступен, показывает ссылку для ручного копирования', async () => {
    stubClipboard(false);
    open({
      invitations: [invitation('h1')],
      extra: {
        [`GET ${API}/invitations/i-h1/link`]: json({
          url: 'https://wedding.example.test/invite#tok',
        }),
      },
    });

    fireEvent.click(await button('Скопировать ссылку: Семёновы'));

    expect(await screen.findByRole('textbox', { name: 'Ссылка: Семёновы' })).toHaveValue(
      'https://wedding.example.test/invite#tok',
    );
  });

  it('копирует все ссылки списком «семья — ссылка»', async () => {
    stubClipboard();
    open({
      invitations: [invitation('h1'), invitation('h2')],
      extra: {
        [LINKS]: json([
          {
            invitationId: 'i-h2',
            householdId: 'h2',
            url: 'https://wedding.example.test/en/invite#b',
          },
          { invitationId: 'i-h1', householdId: 'h1', url: 'https://wedding.example.test/invite#a' },
        ]),
      },
    });

    fireEvent.click(await button('Скопировать все ссылки'));

    expect(await screen.findByText('Скопировано ссылок: 2')).toBeInTheDocument();
    expect(clipboard).toBe(
      'Семёновы — https://wedding.example.test/invite#a\nОрловы — https://wedding.example.test/en/invite#b',
    );
  });

  it('ошибку сборки ссылки объясняет словами', async () => {
    stubClipboard();
    open({
      invitations: [invitation('h1')],
      extra: { [`GET ${API}/invitations/i-h1/link`]: failure(409) },
    });

    fireEvent.click(await button('Скопировать ссылку: Семёновы'));

    expect(await screen.findByRole('alert')).toHaveTextContent('Ссылку собрать нельзя');
  });
});

describe('Приглашения: действия', () => {
  it('отмечает приглашение отправленным', async () => {
    const api = open({
      invitations: [invitation('h1')],
      extra: {
        [`POST ${API}/invitations/i-h1/mark-sent`]: json(invitation('h1', { status: 'SENT' })),
      },
    });

    fireEvent.click(await button('Отметить отправленным: Семёновы'));

    expect(await screen.findByText('Отмечено как отправленное')).toBeInTheDocument();
    expect(api.requests.some((r) => r.url.endsWith('/invitations/i-h1/mark-sent'))).toBe(true);
  });

  it('новая ссылка — после подтверждения', async () => {
    const api = open({
      invitations: [invitation('h1', { status: 'SENT' })],
      extra: { [`POST ${API}/invitations/i-h1/rotate`]: json(invitation('h1')) },
    });

    fireEvent.click(await button('Новая ссылка: Семёновы'));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Прежняя ссылка семьи «Семёновы» перестанет работать');
    expect(api.requests.some((r) => r.url.endsWith('/rotate'))).toBe(false);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Новая ссылка' }));

    await waitFor(() => expect(api.requests.some((r) => r.url.endsWith('/rotate'))).toBe(true));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('отзыв — после подтверждения, отмена ничего не отзывает', async () => {
    const api = open({
      invitations: [invitation('h1')],
      extra: {
        [`POST ${API}/invitations/i-h1/revoke`]: json(invitation('h1', { status: 'REVOKED' })),
      },
    });

    fireEvent.click(await button('Отозвать: Семёновы'));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Отмена' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.requests.some((r) => r.url.endsWith('/revoke'))).toBe(false);

    fireEvent.click(await button('Отозвать: Семёновы'));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Отозвать' }),
    );

    await waitFor(() => expect(api.requests.some((r) => r.url.endsWith('/revoke'))).toBe(true));
  });

  it('отозванное приглашение восстанавливается и не копируется', async () => {
    const api = open({
      invitations: [invitation('h1', { status: 'REVOKED' })],
      extra: {
        [`POST ${API}/invitations/i-h1/restore`]: json(invitation('h1')),
      },
    });

    expect(screen.queryByRole('button', { name: /Скопировать ссылку/ })).not.toBeInTheDocument();
    fireEvent.click(await button('Восстановить: Семёновы'));

    await waitFor(() => expect(api.requests.some((r) => r.url.endsWith('/restore'))).toBe(true));
  });

  it('ошибка действия показывается, список остаётся', async () => {
    open({
      invitations: [invitation('h1')],
      extra: { [`POST ${API}/invitations/i-h1/mark-sent`]: failure(404) },
    });

    fireEvent.click(await button('Отметить отправленным: Семёновы'));

    expect(await screen.findByRole('alert')).toHaveTextContent('Запись не найдена');
    expect(screen.getByRole('heading', { name: 'Семёновы' })).toBeInTheDocument();
  });
});

describe('Приглашения: состав семьи', () => {
  it('предупреждает об изменившемся составе и подтверждает его', async () => {
    const api = open({
      invitations: [invitation('h1', { membersChanged: true }), invitation('h2')],
      extra: {
        [`PATCH ${API}/invitations/i-h1`]: json(invitation('h1')),
      },
    });

    expect(await screen.findByText(/изменился состав гостей/)).toBeInTheDocument();
    // у семьи без изменений предупреждения нет
    expect(screen.getAllByText(/изменился состав гостей/)).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить состав: Семёновы' }));

    await waitFor(async () =>
      expect(await api.sent(`PATCH ${API}/invitations/i-h1`)).toEqual({
        guestIds: ['h1-g0', 'h1-g1'],
      }),
    );
  });
});

describe('Приглашения: язык семьи', () => {
  it('показывает язык семьи и меняет его', async () => {
    const api = open({
      invitations: [invitation('h1'), invitation('h2')],
      extra: { [`PATCH ${API}/households/h1`]: json({ ...SEMENOVY, locale: 'en' }) },
    });

    const select = await screen.findByRole('combobox', { name: 'Язык приглашения: Семёновы' });
    expect(select).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'Язык приглашения: Орловы' })).toHaveValue('en');

    fireEvent.change(select, { target: { value: 'en' } });

    await waitFor(async () =>
      expect(await api.sent(`PATCH ${API}/households/h1`)).toEqual({ locale: 'en' }),
    );
  });

  it('возврат к «как у свадьбы» стирает язык семьи', async () => {
    const api = open({
      invitations: [invitation('h2')],
      households: [ORLOVY],
      extra: { [`PATCH ${API}/households/h2`]: json({ ...ORLOVY, locale: null }) },
    });

    fireEvent.change(await screen.findByRole('combobox', { name: 'Язык приглашения: Орловы' }), {
      target: { value: '' },
    });

    await waitFor(async () =>
      expect(await api.sent(`PATCH ${API}/households/h2`)).toEqual({ locale: null }),
    );
  });

  it('у свадьбы на одном языке выбора языка нет', async () => {
    open({ wedding: defaultWedding, invitations: [invitation('h1')] });

    await screen.findByRole('heading', { name: 'Семёновы' });
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });
});
