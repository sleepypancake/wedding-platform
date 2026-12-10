// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { handleRevalidate } from './revalidate';

const SECRET = 'test-site-revalidate-secret-0123456789';

const request = (authorization?: string) =>
  new Request('http://site.example.test/api/revalidate', {
    method: 'POST',
    headers: authorization ? { authorization } : {},
  });

describe('handleRevalidate', () => {
  it('верный секрет — кэш сброшен, 204', () => {
    const revalidate = vi.fn();
    const response = handleRevalidate(request(`Bearer ${SECRET}`), revalidate, SECRET);
    expect(response.status).toBe(204);
    expect(revalidate).toHaveBeenCalledOnce();
  });

  it.each([undefined, 'Bearer wrong', `Bearer ${SECRET}x`, SECRET])(
    'неверный или пустой секрет (%s) — 401, кэш не трогается',
    (authorization) => {
      const revalidate = vi.fn();
      expect(handleRevalidate(request(authorization), revalidate, SECRET).status).toBe(401);
      expect(revalidate).not.toHaveBeenCalled();
    },
  );

  it('секрет у сайта не настроен — маршрута как будто нет', () => {
    const revalidate = vi.fn();
    expect(handleRevalidate(request('Bearer '), revalidate, '').status).toBe(404);
    expect(revalidate).not.toHaveBeenCalled();
  });
});
