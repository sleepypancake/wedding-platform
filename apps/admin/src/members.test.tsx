import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { WeddingMember } from '@wedding/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  failure,
  json,
  location,
  meAs,
  never,
  noContent,
  renderAt,
  stubApi,
  WEDDING_ID,
} from '@/test-utils';

const API = `/api/weddings/${WEDDING_ID}`;
const LIST = `GET ${API}/members`;
const PAGE = `/weddings/${WEDDING_ID}/members`;
const ME = 'GET /api/auth/me';

const members: WeddingMember[] = [
  { id: 'm1', email: 'couple@example.test', role: 'COUPLE', hasPassword: true },
  { id: 'm2', email: 'planner@example.test', role: 'PLANNER', hasPassword: false },
];
const link = { token: 'test-token', expiresAt: '2027-01-01T12:00:00.000Z' };

const button = (name: string) => screen.findByRole('button', { name });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Участники: состояния и права', () => {
  it('пока нет ответа, говорит, что загружает', async () => {
    stubApi({ [ME]: json(meAs('COUPLE')), [LIST]: never });

    renderAt(PAGE);

    expect(await screen.findByText('Загружаем…')).toBeInTheDocument();
  });

  it('пустой список и ошибка', async () => {
    const api = stubApi({ [ME]: json(meAs('PLATFORM_ADMIN')), [LIST]: failure(500) });
    renderAt(PAGE);
    expect(await screen.findByRole('alert')).toHaveTextContent('API недоступен');

    api.handlers[LIST] = json([]);
    fireEvent.click(await button('Повторить'));

    expect(await screen.findByText('Участников пока нет')).toBeInTheDocument();
  });

  it('организатору раздел недоступен', async () => {
    const api = stubApi({ [ME]: json(meAs('PLANNER')) });

    renderAt(PAGE);

    expect(await screen.findByRole('alert')).toHaveTextContent('Нет доступа');
    expect(screen.queryByRole('link', { name: 'Участники' })).not.toBeInTheDocument();
    expect(api.requests.some(({ url }) => url.endsWith('/members'))).toBe(false);
  });

  it('пара видит участников и может убрать только организатора', async () => {
    const api = stubApi({
      [ME]: json(meAs('COUPLE')),
      [LIST]: json(members),
      [`DELETE ${API}/members/m2`]: noContent,
    });
    renderAt(PAGE);

    fireEvent.click(await button('Удалить: planner@example.test'));
    expect(screen.queryByRole('button', { name: 'Добавить участника' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Сменить роль|Ссылка/ })).toBeNull();
    const window = await screen.findByRole('dialog');
    api.handlers[LIST] = json(members.slice(0, 1));
    fireEvent.click(within(window).getByRole('button', { name: 'Удалить' }));

    await waitFor(() => expect(screen.queryByText('planner@example.test')).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Удалить: couple@example.test' })).toBeNull();
    expect(location()).toBe(PAGE);
  });
});

describe('Участники: администратор', () => {
  const asAdmin = () => ({ [ME]: json(meAs('PLATFORM_ADMIN')), [LIST]: json(members) });

  async function add(email: string) {
    fireEvent.click(await button('Добавить участника'));
    await screen.findByRole('dialog');
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
    fireEvent.click(await button('Добавить'));
  }

  it('после добавления показывает ссылку с токеном после # и копирует её', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const api = stubApi({
      ...asAdmin(),
      [`POST ${API}/members`]: json({ member: members[1], link }, 201),
    });
    renderAt(PAGE);

    await add(' New@Example.test ');

    const url = `${window.location.origin}/accept-link#test-token`;
    expect(await screen.findByLabelText('Ссылка')).toHaveValue(url);
    expect(await api.sent(`POST ${API}/members`)).toEqual({
      email: 'new@example.test',
      role: 'COUPLE',
    });
    fireEvent.click(await button('Скопировать'));
    expect(await screen.findByText('Скопировано')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(url);

    // закрытая ссылка больше нигде не показывается
    fireEvent.click(await button('Закрыть'));
    expect(screen.queryByLabelText('Ссылка')).not.toBeInTheDocument();
  });

  it('если пароль уже есть, ссылки нет', async () => {
    stubApi({
      ...asAdmin(),
      [`POST ${API}/members`]: json({ member: members[0], link: null }, 201),
    });
    renderAt(PAGE);

    await add('couple@example.test');

    expect(await screen.findByText(/Ссылка не нужна/)).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('повторное добавление объясняет ошибку', async () => {
    stubApi({ ...asAdmin(), [`POST ${API}/members`]: failure(409) });
    renderAt(PAGE);

    await add('couple@example.test');

    expect(await screen.findByRole('alert')).toHaveTextContent('уже участвует');
  });

  it('новую ссылку выдаёт только после подтверждения', async () => {
    const key = `POST ${API}/members/m2/link`;
    const api = stubApi({ ...asAdmin(), [key]: json(link, 201) });
    renderAt(PAGE);

    fireEvent.click(await button('Ссылка для пароля: planner@example.test'));
    expect(await screen.findByRole('dialog')).toHaveTextContent('прежняя ссылка перестанет');
    expect(api.requests.some(({ method }) => method === 'POST')).toBe(false);
    fireEvent.click(await button('Выдать ссылку'));

    expect(await screen.findByLabelText('Ссылка')).toBeInTheDocument();
  });

  it('меняет роль', async () => {
    const key = `PATCH ${API}/members/m2`;
    const api = stubApi({ ...asAdmin(), [key]: json(members[1]) });
    renderAt(PAGE);

    fireEvent.click(await button('Сменить роль: planner@example.test'));
    fireEvent.click(await button('Сохранить'));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await api.sent(key)).toEqual({ role: 'PLANNER' });
  });
});
