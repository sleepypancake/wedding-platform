import { randomUUID } from 'node:crypto';
import type { Wedding } from '@wedding/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, login, sessionCookie, startTestApp, testData } from './helpers/test-app.js';

type TestApp = Awaited<ReturnType<typeof startTestApp>>;
type Who = 'couple' | 'planner' | 'admin' | 'stranger';

let ctx: TestApp;
const data = testData(() => ctx.prisma);
const cookies = {} as Record<Who, string>;
let ours: { id: string; slug: string };
let theirs: { id: string; slug: string };

beforeAll(async () => {
  ctx = await startTestApp();

  const users = {
    couple: await data.createUser(),
    planner: await data.createUser(),
    admin: await data.createUser({ platformAdmin: true }),
    stranger: await data.createUser(),
  };
  ours = await data.createWedding([
    { userId: users.couple.id, role: 'COUPLE' },
    { userId: users.planner.id, role: 'PLANNER' },
  ]);
  theirs = await data.createWedding([{ userId: users.stranger.id, role: 'COUPLE' }]);

  for (const [who, user] of Object.entries(users)) {
    cookies[who as Who] = sessionCookie(await login(ctx.url, user.email));
  }
});

afterAll(async () => {
  await data.cleanUp();
  await ctx.app.close();
});

const send = (who: Who | null, path: string, method = 'GET', body?: unknown) =>
  call<Wedding>(ctx.url, path, { method, body, cookie: who ? cookies[who] : undefined });

const newSlug = () => `test-${randomUUID()}`;

async function create(body: Record<string, unknown>, who: Who = 'admin') {
  const response = await send(who, '/weddings', 'POST', body);
  if (response.status === 201) data.track(response.body.id);
  return response;
}

describe('POST /weddings', () => {
  it('администратор создаёт свадьбу; настройки по умолчанию', async () => {
    const slug = newSlug();

    const response = await create({ name: '  Анна и Пётр  ', slug });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: expect.any(String),
      name: 'Анна и Пётр',
      slug,
      status: 'DRAFT',
      eventDate: null,
      timezone: 'Asia/Yerevan',
      rsvpDeadline: null,
      siteUrl: null,
      languages: ['ru'],
      siteFrontendKey: null,
    });
  });

  it('хранит дату как момент времени и часовой пояс', async () => {
    const response = await create({
      name: 'Test',
      slug: newSlug(),
      eventDate: '2027-06-12T15:00:00+03:00',
      timezone: 'Europe/Moscow',
    });

    expect(response.body).toMatchObject({
      eventDate: '2027-06-12T12:00:00.000Z',
      timezone: 'Europe/Moscow',
    });
  });

  it.each(['couple', 'planner', 'stranger'] as const)('%s не может создать', async (who) => {
    expect((await create({ name: 'Test', slug: newSlug() }, who)).status).toBe(403);
  });

  it('без сессии — 401', async () => {
    expect((await send(null, '/weddings', 'POST', { name: 'Test', slug: 'x' })).status).toBe(401);
  });

  it('занятый slug — 409', async () => {
    expect((await create({ name: 'Test', slug: ours.slug })).status).toBe(409);
  });

  it.each([
    ['пустое название', { name: '  ' }],
    ['слишком длинное название', { name: 'а'.repeat(201) }],
    ['slug с пробелом', { slug: 'a b' }],
    ['неизвестный пояс', { timezone: 'Mars/Olympus' }],
    ['смещение вместо пояса', { timezone: '+03:00' }],
    ['дата без часового пояса', { eventDate: '2027-06-12T15:00:00' }],
    ['нелепый год', { eventDate: '0001-06-12T15:00:00Z' }],
  ])('%s — 400', async (_case, patch) => {
    expect((await create({ name: 'Test', slug: newSlug(), ...patch })).status).toBe(400);
  });
});

describe('GET /weddings/:weddingId', () => {
  it.each(['couple', 'planner', 'admin'] as const)('%s видит свадьбу', async (who) => {
    const response = await send(who, `/weddings/${ours.id}`);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: ours.id,
      slug: ours.slug,
      eventDate: null,
      timezone: 'Asia/Yerevan',
    });
  });

  it('чужая свадьба — 404', async () => {
    expect((await send('couple', `/weddings/${theirs.id}`)).status).toBe(404);
    expect((await send('stranger', `/weddings/${ours.id}`)).status).toBe(404);
  });
});

describe('PATCH /weddings/:weddingId', () => {
  it.each(['couple', 'planner', 'admin'] as const)('%s меняет настройки', async (who) => {
    const response = await send(who, `/weddings/${ours.id}`, 'PATCH', {
      name: `Свадьба ${who}`,
      eventDate: '2027-07-01T10:00:00Z',
      timezone: 'Europe/Berlin',
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      name: `Свадьба ${who}`,
      eventDate: '2027-07-01T10:00:00.000Z',
      timezone: 'Europe/Berlin',
    });
  });

  it('не присланные поля не меняет, а null стирает дату', async () => {
    await send('couple', `/weddings/${ours.id}`, 'PATCH', {
      eventDate: '2027-07-01T10:00:00Z',
      timezone: 'Europe/Paris',
    });

    const renamed = await send('couple', `/weddings/${ours.id}`, 'PATCH', { name: 'Новое' });
    expect(renamed.body).toMatchObject({
      eventDate: '2027-07-01T10:00:00.000Z',
      timezone: 'Europe/Paris',
    });
    const cleared = await send('couple', `/weddings/${ours.id}`, 'PATCH', { eventDate: null });
    expect(cleared.body).toMatchObject({ eventDate: null, timezone: 'Europe/Paris' });
  });

  it('не меняет slug и статус', async () => {
    const response = await send('couple', `/weddings/${ours.id}`, 'PATCH', {
      slug: newSlug(),
      status: 'ARCHIVED',
    });

    expect(response.body).toMatchObject({ slug: ours.slug, status: 'DRAFT' });
  });

  it('чужая свадьба — 404 и без изменений', async () => {
    expect((await send('couple', `/weddings/${theirs.id}`, 'PATCH', { name: 'X' })).status).toBe(
      404,
    );
    expect((await send('admin', `/weddings/${theirs.id}`)).body.name).toBe('Test wedding');
  });
});

describe('PATCH /weddings/:weddingId/management', () => {
  const manage = (who: Who, id: string, body: unknown) =>
    send(who, `/weddings/${id}/management`, 'PATCH', body);

  it('администратор меняет slug и статус; архив виден в /auth/me', async () => {
    const { body: wedding } = await create({ name: 'Test', slug: newSlug() });
    const slug = newSlug();

    const response = await manage('admin', wedding.id, { slug, status: 'ARCHIVED' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ slug, status: 'ARCHIVED' });
    const me = await call<{ isPlatformAdmin: boolean; weddings: { id: string }[] }>(
      ctx.url,
      '/auth/me',
      { cookie: cookies.admin },
    );
    expect(me.body.isPlatformAdmin).toBe(true);
    expect(me.body.weddings.find(({ id }) => id === wedding.id)).toMatchObject({
      slug,
      status: 'ARCHIVED',
    });
  });

  it.each([
    ['couple', 403],
    ['planner', 403],
    ['stranger', 404],
  ] as const)('%s — %i', async (who, expected) => {
    expect((await manage(who, ours.id, { status: 'ARCHIVED' })).status).toBe(expected);
  });

  it('занятый slug — 409', async () => {
    expect((await manage('admin', ours.id, { slug: theirs.slug })).status).toBe(409);
  });

  it('неизвестный статус — 400', async () => {
    expect((await manage('admin', ours.id, { status: 'DELETED' })).status).toBe(400);
  });
});

describe('срок ответа, адрес сайта и языки', () => {
  const manage = (who: Who, id: string, body: unknown) =>
    send(who, `/weddings/${id}/management`, 'PATCH', body);

  it('пара и организатор задают срок ответа, а null его снимает', async () => {
    const set = await send('planner', `/weddings/${ours.id}`, 'PATCH', {
      rsvpDeadline: '2027-05-01T21:00:00Z',
    });
    const renamed = await send('couple', `/weddings/${ours.id}`, 'PATCH', { name: 'Новое имя' });
    const cleared = await send('couple', `/weddings/${ours.id}`, 'PATCH', { rsvpDeadline: null });

    expect(set.body.rsvpDeadline).toBe('2027-05-01T21:00:00.000Z');
    expect(renamed.body.rsvpDeadline).toBe('2027-05-01T21:00:00.000Z');
    expect(cleared.body.rsvpDeadline).toBeNull();
  });

  it('администратор платформы задаёт адрес сайта и языки; адрес приводится к источнику', async () => {
    const response = await manage('admin', ours.id, {
      siteUrl: 'https://Site.Example.test/',
      languages: ['en', 'ru'],
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      siteUrl: 'https://site.example.test',
      languages: ['en', 'ru'],
    });
    // видны всем участникам
    expect((await send('planner', `/weddings/${ours.id}`)).body).toMatchObject({
      siteUrl: 'https://site.example.test',
      languages: ['en', 'ru'],
    });
    expect((await manage('admin', ours.id, { siteUrl: null })).body.siteUrl).toBeNull();
  });

  it.each([
    ['couple', 403],
    ['planner', 403],
    ['stranger', 404],
  ] as const)('адрес и языки: %s — %i, значения не меняются', async (who, expected) => {
    const before = (await send('admin', `/weddings/${ours.id}`)).body;

    const response = await manage(who, ours.id, {
      siteUrl: 'https://evil.example.test',
      languages: ['de'],
    });

    expect(response.status).toBe(expected);
    const after = (await send('admin', `/weddings/${ours.id}`)).body;
    expect(after.siteUrl).toBe(before.siteUrl);
    expect(after.languages).toEqual(before.languages);
  });

  it.each([
    ['адрес с путём', { siteUrl: 'https://site.example.test/path' }],
    ['адрес с токеном в параметре', { siteUrl: 'https://site.example.test/?a=1' }],
    ['адрес с фрагментом', { siteUrl: 'https://site.example.test/#x' }],
    ['адрес с логином', { siteUrl: 'https://user@site.example.test' }],
    ['адрес не http', { siteUrl: 'javascript:alert(1)' }],
    ['адрес без схемы', { siteUrl: 'site.example.test' }],
    ['пустой список языков', { languages: [] }],
    ['повтор языка', { languages: ['ru', 'ru'] }],
    ['неверный код языка', { languages: ['Русский'] }],
    [
      'слишком много языков',
      { languages: Array.from({ length: 11 }, (_, i) => `a${'b'.repeat((i % 2) + 1)}`) },
    ],
  ])('%s — 400', async (_case, body) => {
    expect((await manage('admin', ours.id, body)).status).toBe(400);
  });

  it('свадьба без настроек получает их при первой записи, по умолчанию язык один', async () => {
    const wedding = await data.createWedding();
    const before = await send('admin', `/weddings/${wedding.id}`);

    const updated = await manage('admin', wedding.id, { siteUrl: 'http://localhost:3101' });

    expect(before.body).toMatchObject({ siteUrl: null, languages: ['ru'], rsvpDeadline: null });
    expect(updated.body).toMatchObject({ siteUrl: 'http://localhost:3101', languages: ['ru'] });
  });
});
