import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { MeResponse } from '@wedding/contracts';
import { useState, type ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api';
import { createQueryClient } from '@/query-client';
import { AppRoutes } from '@/routes';

const me: MeResponse = {
  email: 'test-user@example.test',
  weddings: [
    {
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Тестовая свадьба',
      slug: 'test-wedding',
      role: 'PLANNER',
      permissions: ['wedding.view'],
    },
  ],
};

type Reply = () => Response | Promise<Response>;

const json =
  (body: unknown, status = 200): Reply =>
  () =>
    Response.json(body, { status });
const failure = (status: number) => json({ statusCode: status }, status);
const unreachable: Reply = () => Promise.reject(new TypeError('fetch failed'));
const never: Reply = () => new Promise<Response>(() => {});

// Заглушка API: ответ по «МЕТОД путь»
function stubApi(replies: Record<string, Reply>) {
  const requests: Request[] = [];
  const handlers = { 'GET /api/health': json({ status: 'ok' }), ...replies };

  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => {
      requests.push(request.clone());
      const key = `${request.method} ${new URL(request.url).pathname}`;
      const reply = handlers[key as keyof typeof handlers] as Reply | undefined;
      if (!reply) throw new Error(`Неожиданный запрос: ${key}`);
      return reply();
    }),
  );

  return { requests, handlers: handlers as Record<string, Reply> };
}

function Location() {
  return <span data-testid="location">{useLocation().pathname}</span>;
}

function renderAt(path: string, extra?: ReactNode) {
  const queryClient = createQueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
        <Location />
        {extra}
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return queryClient;
}

const location = () => screen.getByTestId('location').textContent;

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
