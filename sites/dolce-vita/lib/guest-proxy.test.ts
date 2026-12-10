import { describe, expect, it, vi } from 'vitest';
import { proxyGuestRequest } from './guest-proxy';

const TOKEN = 'T'.repeat(43);
const API = 'http://api.example.test';

const request = (method: string, token: string | null = TOKEN, body?: string) =>
  new Request('http://site.example.test/api/guest/rsvp', {
    method,
    headers: token === null ? {} : { authorization: `Bearer ${token}` },
    body,
  });

const upstream = (status: number, body: unknown = null) =>
  vi.fn<typeof fetch>(() =>
    Promise.resolve(
      body === null ? new Response(null, { status }) : Response.json(body, { status }),
    ),
  );

describe('proxyGuestRequest', () => {
  it('передаёт запрос в API с токеном и возвращает ответ', async () => {
    const fetchApi = upstream(200, { householdName: 'Семья' });

    const response = await proxyGuestRequest(request('GET'), '/guest/invitation', {
      fetch: fetchApi,
      apiUrl: API,
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ householdName: 'Семья' });
    expect(response.headers.get('cache-control')).toBe('no-store');
    const [url, init] = fetchApi.mock.calls[0]!;
    expect(url).toBe(`${API}/guest/invitation`);
    expect(init?.method).toBe('GET');
    expect(init?.headers).toEqual({ authorization: `Bearer ${TOKEN}` });
  });

  it('передаёт тело ответа гостя как есть', async () => {
    const fetchApi = upstream(200, {});
    const body = JSON.stringify({ guests: [], answers: [] });

    await proxyGuestRequest(request('PUT', TOKEN, body), '/guest/rsvp', {
      fetch: fetchApi,
      apiUrl: API,
    });

    const [url, init] = fetchApi.mock.calls[0]!;
    expect(url).toBe(`${API}/guest/rsvp`);
    expect(init?.body).toBe(body);
    expect(init?.headers).toMatchObject({ 'content-type': 'application/json' });
  });

  it.each([null, 'short', `${'T'.repeat(42)}!`])(
    'без правильного токена (%s) отвечает 404 и не обращается к API',
    async (token) => {
      const fetchApi = upstream(200, {});

      const response = await proxyGuestRequest(request('GET', token), '/guest/invitation', {
        fetch: fetchApi,
        apiUrl: API,
      });

      expect(response.status).toBe(404);
      expect(fetchApi).not.toHaveBeenCalled();
    },
  );

  it.each([400, 404, 409, 429])('пропускает статус %i без тела', async (status) => {
    const response = await proxyGuestRequest(request('GET'), '/guest/invitation', {
      fetch: upstream(status, { message: 'внутренние подробности' }),
      apiUrl: API,
    });

    expect(response.status).toBe(status);
    expect(await response.text()).toBe('');
  });

  it.each([401, 403, 500, 503])('статус %i API превращает в 502', async (status) => {
    const response = await proxyGuestRequest(request('GET'), '/guest/invitation', {
      fetch: upstream(status),
      apiUrl: API,
    });

    expect(response.status).toBe(502);
  });

  it('недоступный API даёт 502, а не падение', async () => {
    const fetchApi = vi.fn<typeof fetch>(() => Promise.reject(new TypeError('fetch failed')));

    const response = await proxyGuestRequest(request('GET'), '/guest/invitation', {
      fetch: fetchApi,
      apiUrl: API,
    });

    expect(response.status).toBe(502);
  });

  it('слишком большое тело по заявленному размеру отклоняется, не читаясь', async () => {
    const fetchApi = upstream(200, {});
    const big = new Request('http://site.example.test/api/guest/rsvp', {
      method: 'PUT',
      headers: { authorization: `Bearer ${TOKEN}`, 'content-length': String(256 * 1024 + 1) },
      body: '{}',
    });

    const response = await proxyGuestRequest(big, '/guest/rsvp', { fetch: fetchApi, apiUrl: API });

    expect(response.status).toBe(400);
    expect(fetchApi).not.toHaveBeenCalled();
  });

  it('размер считается в байтах: кириллица занимает по два', async () => {
    const fetchApi = upstream(200, {});

    const response = await proxyGuestRequest(
      request('PUT', TOKEN, 'я'.repeat(140_000)),
      '/guest/rsvp',
      { fetch: fetchApi, apiUrl: API },
    );

    expect(response.status).toBe(400);
    expect(fetchApi).not.toHaveBeenCalled();
  });

  it('слишком большое тело отклоняется до обращения к API', async () => {
    const fetchApi = upstream(200, {});

    const response = await proxyGuestRequest(
      request('PUT', TOKEN, 'x'.repeat(256 * 1024 + 1)),
      '/guest/rsvp',
      { fetch: fetchApi, apiUrl: API },
    );

    expect(response.status).toBe(400);
    expect(fetchApi).not.toHaveBeenCalled();
  });
});
