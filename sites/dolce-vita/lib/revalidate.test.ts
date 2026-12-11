// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleRevalidate } from './revalidate';

const SECRET = 'test-site-revalidate-secret-0123456789';
const WEDDING = '5a1e0000-0000-4000-8000-000000000001';

const request = (authorization?: string, body?: unknown) =>
  new Request('http://site.example.test/api/revalidate', {
    method: 'POST',
    headers: {
      ...(authorization ? { authorization } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('handleRevalidate', () => {
  it('верный секрет — сброшен кэш свадьбы из тела, 204', async () => {
    vi.stubEnv('WEDDING_ID', '');
    const revalidate = vi.fn();
    const response = await handleRevalidate(
      request(`Bearer ${SECRET}`, { weddingId: WEDDING.toUpperCase() }),
      revalidate,
      SECRET,
    );
    expect(response.status).toBe(204);
    expect(revalidate).toHaveBeenCalledExactlyOnceWith(WEDDING);
  });

  it('свадьба не названа: сайт одной свадьбы сбрасывает её кэш, общий сервер — 400', async () => {
    const revalidate = vi.fn();
    vi.stubEnv('WEDDING_ID', WEDDING);
    expect((await handleRevalidate(request(`Bearer ${SECRET}`), revalidate, SECRET)).status).toBe(
      204,
    );
    expect(revalidate).toHaveBeenCalledWith(WEDDING);

    vi.stubEnv('WEDDING_ID', '');
    revalidate.mockClear();
    for (const body of [undefined, { weddingId: 'nope' }, 'not json']) {
      const response = await handleRevalidate(
        request(`Bearer ${SECRET}`, body),
        revalidate,
        SECRET,
      );
      expect(response.status).toBe(400);
    }
    expect(revalidate).not.toHaveBeenCalled();
  });

  it.each([undefined, 'Bearer wrong', `Bearer ${SECRET}x`, SECRET])(
    'неверный или пустой секрет (%s) — 401, кэш не трогается',
    async (authorization) => {
      const revalidate = vi.fn();
      const response = await handleRevalidate(
        request(authorization, { weddingId: WEDDING }),
        revalidate,
        SECRET,
      );
      expect(response.status).toBe(401);
      expect(revalidate).not.toHaveBeenCalled();
    },
  );

  it('секрет у сайта не настроен — маршрута как будто нет', async () => {
    const revalidate = vi.fn();
    expect((await handleRevalidate(request('Bearer '), revalidate, '')).status).toBe(404);
    expect(revalidate).not.toHaveBeenCalled();
  });
});
