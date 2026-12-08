import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiStatus } from '@/api-status';

const ok = () => Promise.resolve(Response.json({ status: 'ok' }));
const unreachable = () => Promise.reject(new TypeError('fetch failed'));

describe('ApiStatus', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('показывает, что API работает, когда ответ получен', async () => {
    const fetchMock = vi.fn<typeof fetch>(ok);
    vi.stubGlobal('fetch', fetchMock);

    render(<ApiStatus />);

    expect(await screen.findByText('API работает')).toBeInTheDocument();
    const request = fetchMock.mock.calls[0]?.[0] as Request;
    expect(new URL(request.url).pathname).toBe('/api/health');
  });

  it('показывает, что API недоступен, когда запрос не прошёл', async () => {
    vi.stubGlobal('fetch', vi.fn(unreachable));

    render(<ApiStatus />);

    expect(await screen.findByText('API недоступен')).toBeInTheDocument();
  });

  it('показывает, что API недоступен, при ошибке сервера', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 502 }))),
    );

    render(<ApiStatus />);

    expect(await screen.findByText('API недоступен')).toBeInTheDocument();
  });

  it('повторяет проверку по кнопке', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(unreachable).mockImplementation(ok));
    render(<ApiStatus />);
    await screen.findByText('API недоступен');

    fireEvent.click(screen.getByRole('button', { name: 'Проверить снова' }));

    expect(await screen.findByText('API работает')).toBeInTheDocument();
  });
});
