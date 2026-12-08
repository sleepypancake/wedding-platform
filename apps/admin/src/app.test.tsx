import { useQuery } from '@tanstack/react-query';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api';
import { failure, json, location, meAs, never, renderAt, stubApi, unreachable } from '@/test-utils';

const me = meAs('PLANNER');

async function submitLogin(email = 'test-user@example.test', password = 'test-password-123') {
  fireEvent.change(await screen.findByLabelText('Email'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Войти' }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Без сессии', () => {
  it.each(['/', '/login', '/weddings/1/guests'])('адрес %s ведёт на вход', async (path) => {
    stubApi({ 'GET /api/auth/me': failure(401) });

    renderAt(path);

    expect(await screen.findByRole('button', { name: 'Войти' })).toBeInTheDocument();
    expect(location()).toBe('/login');
  });
});

describe('Проверка сессии', () => {
  it('пока нет ответа, говорит, что проверяет вход', () => {
    stubApi({ 'GET /api/auth/me': never });

    renderAt('/');

    expect(screen.getByRole('status')).toHaveTextContent('Проверяем вход…');
  });

  it.each([
    ['нет ответа', unreachable],
    ['ошибка сервера', failure(502)],
  ])('%s: «API недоступен» и повтор', async (_case, reply) => {
    const api = stubApi({ 'GET /api/auth/me': reply });
    renderAt('/');
    expect(await screen.findByRole('alert')).toHaveTextContent('API недоступен');

    api.handlers['GET /api/auth/me'] = json(me);
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByText(me.email)).toBeInTheDocument();
  });
});

describe('Страница входа', () => {
  it('подписывает поля и подсказывает браузеру, что в них', async () => {
    stubApi({ 'GET /api/auth/me': failure(401) });

    renderAt('/login');

    expect(await screen.findByLabelText('Email')).toHaveAttribute('autocomplete', 'username');
    expect(screen.getByLabelText('Пароль')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Пароль')).toHaveAttribute('autocomplete', 'current-password');
  });

  it('не отправляет пустую форму и переходит к первому полю с ошибкой', async () => {
    const api = stubApi({ 'GET /api/auth/me': failure(401) });
    renderAt('/login');

    fireEvent.click(await screen.findByRole('button', { name: 'Войти' }));

    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Укажите email');
    expect(screen.getByLabelText('Пароль')).toHaveAccessibleDescription('Введите пароль');
    expect(screen.getByLabelText('Email')).toHaveFocus();
    expect(api.requests.filter(({ method }) => method === 'POST')).toEqual([]);
  });

  it('при отправке блокирует кнопку', async () => {
    stubApi({ 'GET /api/auth/me': failure(401), 'POST /api/auth/login': never });
    renderAt('/login');

    await submitLogin();

    expect(await screen.findByRole('button', { name: 'Входим…' })).toBeDisabled();
  });

  it.each([
    ['неверные данные', failure(401), 'Неверный email или пароль'],
    ['слишком много попыток', failure(429), 'Слишком много попыток входа. Попробуйте позже'],
    ['ошибка сервера', failure(500), 'API недоступен. Попробуйте ещё раз'],
    ['нет ответа', unreachable, 'API недоступен. Попробуйте ещё раз'],
  ])('%s: объявляет ошибку и даёт повторить', async (_case, reply, message) => {
    stubApi({ 'GET /api/auth/me': failure(401), 'POST /api/auth/login': reply });
    renderAt('/login');

    await submitLogin();

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('button', { name: 'Войти' })).toBeEnabled();
    expect(location()).toBe('/login');
  });

  it('после неверного пароля не перепроверяет сессию', async () => {
    const api = stubApi({
      'GET /api/auth/me': failure(401),
      'POST /api/auth/login': failure(401),
    });
    renderAt('/login');
    await waitFor(() => expect(api.requests).toHaveLength(1));

    await submitLogin();
    await screen.findByRole('alert');

    expect(api.requests.map(({ method }) => method)).toEqual(['GET', 'POST']);
  });

  it('после входа открывает главную', async () => {
    const api = stubApi({
      'GET /api/auth/me': failure(401),
      'POST /api/auth/login': json(me),
    });
    renderAt('/login');

    await submitLogin(' Test-User@Example.test ');

    expect(await screen.findByText(me.email)).toBeInTheDocument();
    expect(location()).toBe('/');
    const sent = api.requests.find(({ method }) => method === 'POST');
    expect(await sent?.json()).toEqual({
      email: 'test-user@example.test',
      password: 'test-password-123',
    });
  });

  it('с действующей сессией сразу ведёт на главную', async () => {
    stubApi({ 'GET /api/auth/me': json(me) });

    renderAt('/login');

    expect(await screen.findByText(me.email)).toBeInTheDocument();
    expect(location()).toBe('/');
  });
});

describe('Главная', () => {
  it('показывает email, свои свадьбы с ролью и состояние API', async () => {
    stubApi({ 'GET /api/auth/me': json(me) });

    renderAt('/');

    expect(await screen.findByText(me.email)).toBeInTheDocument();
    const item = screen.getByRole('listitem');
    expect(item).toHaveTextContent('Тестовая свадьба');
    expect(item).toHaveTextContent('Организатор');
    expect(await screen.findByText('API работает')).toBeInTheDocument();
  });

  it('без свадеб показывает пустой список', async () => {
    stubApi({ 'GET /api/auth/me': json({ ...me, weddings: [] }) });

    renderAt('/');

    expect(await screen.findByText('Свадеб пока нет')).toBeInTheDocument();
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('«Выйти» завершает сессию и ведёт на вход', async () => {
    const api = stubApi({
      'GET /api/auth/me': json(me),
      'POST /api/auth/logout': () => new Response(null, { status: 204 }),
    });
    renderAt('/');
    const button = await screen.findByRole('button', { name: 'Выйти' });

    api.handlers['GET /api/auth/me'] = failure(401);
    fireEvent.click(button);

    expect(await screen.findByRole('button', { name: 'Войти' })).toBeInTheDocument();
    expect(location()).toBe('/login');
    expect(screen.queryByText(me.email)).not.toBeInTheDocument();
  });

  it('если выход не удался, остаётся на главной и сообщает об этом', async () => {
    stubApi({ 'GET /api/auth/me': json(me), 'POST /api/auth/logout': unreachable });
    renderAt('/');

    fireEvent.click(await screen.findByRole('button', { name: 'Выйти' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось выйти');
    expect(location()).toBe('/');
  });
});

describe('Потеря сессии', () => {
  it('401 при повторной проверке ведёт на вход', async () => {
    const api = stubApi({ 'GET /api/auth/me': json(me) });
    const queryClient = renderAt('/');
    await screen.findByText(me.email);

    api.handlers['GET /api/auth/me'] = failure(401);
    await queryClient.refetchQueries();

    expect(await screen.findByRole('button', { name: 'Войти' })).toBeInTheDocument();
    expect(location()).toBe('/login');
  });

  it('401 от любого другого запроса тоже ведёт на вход', async () => {
    const api = stubApi({ 'GET /api/auth/me': json(me) });
    function Probe({ enabled }: { enabled: boolean }) {
      useQuery({
        queryKey: ['probe'],
        queryFn: () => Promise.reject(new ApiError(401)),
        enabled,
      });
      return null;
    }
    function Trigger() {
      const [enabled, setEnabled] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setEnabled(true)}>
            probe
          </button>
          <Probe enabled={enabled} />
        </>
      );
    }
    renderAt('/', <Trigger />);
    await screen.findByText(me.email);

    api.handlers['GET /api/auth/me'] = failure(401);
    fireEvent.click(screen.getByRole('button', { name: 'probe' }));

    expect(await screen.findByRole('button', { name: 'Войти' })).toBeInTheDocument();
    expect(location()).toBe('/login');
  });
});
