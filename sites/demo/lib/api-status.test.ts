import { afterEach, describe, expect, it, vi } from 'vitest';
import { isApiAvailable } from './api-status';

describe('isApiAvailable', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('без API_URL обращается к локальному API', async () => {
    vi.stubEnv('API_URL', undefined);
    const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ status: 'ok' })));
    vi.stubGlobal('fetch', fetchMock);

    await expect(isApiAvailable()).resolves.toBe(true);
    expect((fetchMock.mock.calls[0]?.[0] as Request).url).toBe('http://localhost:3000/health');
  });

  it('возвращает false, когда API недоступен', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('fetch failed'))),
    );

    await expect(isApiAvailable('http://api.example.test')).resolves.toBe(false);
  });
});
