import type { GuestInvitation } from '@wedding/contracts';
import { describe, expect, it, vi } from 'vitest';
import { createInvitationClient, type FetchLike } from './api.js';

const TOKEN = 'a'.repeat(43);
const invitation = { weddingName: 'Test' } as GuestInvitation;

const respond = (status: number, body: unknown = {}): FetchLike =>
  vi.fn(async () => ({ status, json: async () => body }));

describe('клиент страницы приглашения', () => {
  it('загрузка: токен идёт в заголовке, а не в адресе', async () => {
    const fetch = respond(200, invitation);
    const result = await createInvitationClient({ fetch }).load(TOKEN);

    expect(result).toEqual({ kind: 'ok', invitation });
    const [url, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(url).toBe('/api/guest/invitation');
    expect(url).not.toContain(TOKEN);
    expect(init?.method).toBe('GET');
    expect(init?.headers).toEqual({ authorization: `Bearer ${TOKEN}` });
    expect(init?.body).toBeUndefined();
  });

  it('отправка: тело в JSON, токен в заголовке', async () => {
    const fetch = respond(200, invitation);
    const body = { guests: [], answers: [] };

    await createInvitationClient({ fetch, basePath: '/x' }).submit(TOKEN, body);

    const [url, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(url).toBe('/x/rsvp');
    expect(init?.method).toBe('PUT');
    expect(init?.headers).toMatchObject({
      authorization: `Bearer ${TOKEN}`,
      'content-type': 'application/json',
    });
    expect(JSON.parse(init?.body ?? '')).toEqual(body);
  });

  it.each([
    [404, 'invalid-link'],
    [409, 'conflict'],
    [400, 'rejected'],
    [429, 'rate-limited'],
    [500, 'server-error'],
    [502, 'server-error'],
  ])('ответ %i — %s', async (status, kind) => {
    expect(await createInvitationClient({ fetch: respond(status) }).load(TOKEN)).toEqual({ kind });
  });

  it('сбой сети — network-error', async () => {
    const fetch: FetchLike = vi.fn(async () => {
      throw new TypeError('test: failed to fetch');
    });

    expect(await createInvitationClient({ fetch }).load(TOKEN)).toEqual({ kind: 'network-error' });
  });

  it('нечитаемый ответ — network-error, а не падение страницы', async () => {
    const fetch: FetchLike = vi.fn(async () => ({
      status: 200,
      json: async () => {
        throw new SyntaxError('test: bad json');
      },
    }));

    expect(await createInvitationClient({ fetch }).load(TOKEN)).toEqual({ kind: 'network-error' });
  });
});
