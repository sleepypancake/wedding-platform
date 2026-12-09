import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { failure, json, location, noContent, renderAt, stubApi, unreachable } from '@/test-utils';

const ACCEPT = 'POST /api/auth/accept-link';
const PAGE = '/accept-link#test-token';

function submit(password: string, repeat = password) {
  fireEvent.change(screen.getByLabelText('Новый пароль'), { target: { value: password } });
  fireEvent.change(screen.getByLabelText('Повторите пароль'), { target: { value: repeat } });
  fireEvent.click(screen.getByRole('button', { name: 'Задать пароль' }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Задание пароля по ссылке', () => {
  it('открывается без входа и не проверяет сессию', () => {
    const api = stubApi({});

    renderAt(PAGE);

    expect(screen.getByLabelText('Новый пароль')).toHaveAttribute('autocomplete', 'new-password');
    expect(location()).toBe('/accept-link');
    expect(api.requests).toEqual([]);
  });

  it('без токена говорит, что ссылка не действует', () => {
    stubApi({});

    renderAt('/accept-link');

    expect(screen.getByRole('heading', { name: 'Ссылка не действует' })).toBeInTheDocument();
  });

  it.each([
    ['short', 'short', 'Новый пароль', 'Пароль: от 12 до 128 символов'],
    ['test-password-123', 'other-password-1', 'Повторите пароль', 'Пароли не совпадают'],
  ])('не отправляет «%s» / «%s»', (password, repeat, label, message) => {
    const api = stubApi({});
    renderAt(PAGE);

    submit(password, repeat);

    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(screen.getByLabelText(label)).toHaveFocus();
    expect(api.requests).toEqual([]);
  });

  it('задаёт пароль, называет почту и ведёт ко входу', async () => {
    const api = stubApi({
      [ACCEPT]: json({ email: 'new@example.test' }),
      'POST /api/auth/logout': noContent,
      'GET /api/auth/me': failure(401),
    });
    renderAt(PAGE);

    submit('test-password-123');

    expect(await screen.findByText('new@example.test')).toBeInTheDocument();
    expect(await api.sent(ACCEPT)).toEqual({
      token: 'test-token',
      password: 'test-password-123',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Перейти ко входу' }));
    expect(await screen.findByRole('button', { name: 'Войти' })).toBeInTheDocument();
    expect(location()).toBe('/login');
  });

  it('если выйти не удалось, остаётся на странице и объясняет', async () => {
    stubApi({
      [ACCEPT]: json({ email: 'new@example.test' }),
      'POST /api/auth/logout': unreachable,
    });
    renderAt(PAGE);
    submit('test-password-123');

    fireEvent.click(await screen.findByRole('button', { name: 'Перейти ко входу' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось выйти');
    expect(location()).toBe('/accept-link');
  });

  it('недействительную ссылку объясняет', async () => {
    stubApi({ [ACCEPT]: failure(410) });
    renderAt(PAGE);

    submit('test-password-123');

    expect(await screen.findByRole('heading', { name: 'Ссылка не действует' })).toBeInTheDocument();
  });

  it.each([
    ['слишком много попыток', failure(429), 'Слишком много попыток'],
    ['нет ответа', unreachable, 'API недоступен'],
  ])('%s: объявляет ошибку и даёт повторить', async (_case, reply, message) => {
    stubApi({ [ACCEPT]: reply });
    renderAt(PAGE);

    submit('test-password-123');

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('button', { name: 'Задать пароль' })).toBeEnabled();
  });
});
