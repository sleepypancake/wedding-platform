import { createHash } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LOGIN_ATTEMPTS_PER_EMAIL,
  LOGIN_ATTEMPTS_PER_IP,
} from '../src/modules/auth/login-throttle.js';
import { SessionService } from '../src/modules/auth/session.service.js';
import { login, sessionCookie, startTestApp, TEST_PASSWORD, testData } from './helpers/test-app.js';

const DAY_MS = 24 * 60 * 60 * 1000;

type TestApp = Awaited<ReturnType<typeof startTestApp>>;

// приложение на каждый тест: счётчики попыток входа живут в памяти процесса
let ctx: TestApp;
const data = testData(() => ctx.prisma);

beforeEach(async () => {
  ctx = await startTestApp();
});

afterEach(async () => {
  await data.cleanUp();
  await ctx.app.close();
});

const me = (cookie?: string) => fetch(`${ctx.url}/auth/me`, { headers: cookie ? { cookie } : {} });

const logout = (cookie: string, headers = {}) =>
  fetch(`${ctx.url}/auth/logout`, { method: 'POST', headers: { cookie, ...headers } });

const sessionOf = (userId: string) => ctx.prisma.session.findFirstOrThrow({ where: { userId } });

async function signedIn() {
  const user = await data.createUser();
  const cookie = sessionCookie(await login(ctx.url, user.email));
  return { user, cookie };
}

describe('POST /auth/login', () => {
  it('открывает сессию и отдаёт пользователя с его свадьбами и правами', async () => {
    const user = await data.createUser();
    const wedding = await data.createWedding([{ userId: user.id, role: 'PLANNER' }]);
    await data.createWedding();

    const response = await login(ctx.url, user.email);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      email: user.email,
      isPlatformAdmin: false,
      weddings: [
        {
          id: wedding.id,
          name: wedding.name,
          slug: wedding.slug,
          status: 'DRAFT',
          role: 'PLANNER',
          permissions: expect.arrayContaining(['wedding.view', 'guests.edit']),
        },
      ],
    });
    expect((await me(sessionCookie(response))).status).toBe(200);
  });

  it('ставит cookie __Host- с HttpOnly, Secure, SameSite=Lax, Path=/ и без Domain', async () => {
    const user = await data.createUser();

    const response = await login(ctx.url, user.email);
    const [cookie] = response.headers.getSetCookie();

    expect(cookie).toMatch(/^__Host-wedding_session=[\w-]{43};/);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain(`Max-Age=${30 * 24 * 60 * 60}`);
    expect(cookie).not.toContain('Domain');
  });

  it('хранит в базе только SHA-256 токена', async () => {
    const { user, cookie } = await signedIn();
    const token = cookie.split('=')[1]!;

    expect((await sessionOf(user.id)).tokenHash).toBe(
      createHash('sha256').update(token).digest('hex'),
    );
  });

  it('не различает регистр email', async () => {
    const user = await data.createUser();

    expect((await login(ctx.url, ` ${user.email.toUpperCase()} `)).status).toBe(200);
  });

  it('одинаково отвечает на неизвестный email и неверный пароль', async () => {
    const user = await data.createUser();

    const wrongPassword = await login(ctx.url, user.email, 'wrong-password-123');
    const unknownEmail = await login(ctx.url, 'nobody@example.test');

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(await unknownEmail.json()).toEqual(await wrongPassword.json());
    expect(wrongPassword.headers.getSetCookie()).toEqual([]);
    expect(unknownEmail.headers.getSetCookie()).toEqual([]);
  });

  it('отклоняет некорректное тело с кодом 400', async () => {
    expect((await login(ctx.url, 'test-user')).status).toBe(400);
  });

  it('удаляет просроченные сессии', async () => {
    const { user } = await signedIn();
    const expired = await sessionOf(user.id);
    await ctx.prisma.session.update({
      where: { id: expired.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    await login(ctx.url, user.email);

    expect(await ctx.prisma.session.findUnique({ where: { id: expired.id } })).toBeNull();
  });

  it('не возвращает пароль в тексте ошибки и не пишет его в лог', async () => {
    const error = vi.spyOn(Logger.prototype, 'error');
    const warn = vi.spyOn(Logger.prototype, 'warn');
    const post = (body: string) =>
      fetch(`${ctx.url}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      });

    const responses = await Promise.all([
      post('{"email":"a@example.test","password":secret-value-123}'),
      post('{"email":"a@example.test","password":"secret-value-123"'),
      post(`{"email":"a@example.test","password":"${'secret-value-123'.repeat(10)}"}`),
      post('{"email":"a@example.test","password":["secret-value-123"]}'),
    ]);

    for (const response of responses) {
      expect(response.status).toBe(400);
      expect(await response.text()).not.toContain('secret');
    }
    expect(JSON.stringify([error.mock.calls, warn.mock.calls])).not.toContain('secret');
    vi.restoreAllMocks();
  });
});

describe('Ограничение попыток входа', () => {
  it('по email: после лимита отвечает 429 даже на верный пароль', async () => {
    const user = await data.createUser();
    for (let attempt = 0; attempt < LOGIN_ATTEMPTS_PER_EMAIL; attempt += 1) {
      // другой регистр не даёт нового счётчика
      const email = attempt % 2 ? user.email.toUpperCase() : user.email;
      expect((await login(ctx.url, email, 'wrong-password-123')).status).toBe(401);
    }

    expect((await login(ctx.url, user.email, TEST_PASSWORD)).status).toBe(429);
    // другой email с того же адреса ещё не заблокирован
    expect((await login(ctx.url, 'other@example.test')).status).toBe(401);
  });

  it('по IP: после лимита отвечает 429 на любой email', async () => {
    for (let attempt = 0; attempt < LOGIN_ATTEMPTS_PER_IP; attempt += 1) {
      expect((await login(ctx.url, `user-${attempt}@example.test`)).status).toBe(401);
    }

    expect((await login(ctx.url, 'next@example.test')).status).toBe(429);
  });
});

describe('Сессия', () => {
  it.each([
    ['без cookie', undefined],
    ['с неизвестным токеном', '__Host-wedding_session=unknown'],
    ['с cookie без префикса', 'wedding_session=unknown'],
  ])('%s отвечает 401', async (_case, cookie) => {
    expect((await me(cookie)).status).toBe(401);
  });

  it('просроченная не действует', async () => {
    const { user, cookie } = await signedIn();
    await ctx.prisma.session.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    expect((await me(cookie)).status).toBe(401);
  });

  it('не действует дольше 30 дней от входа', async () => {
    const { user, cookie } = await signedIn();
    await ctx.prisma.session.updateMany({
      where: { userId: user.id },
      data: { createdAt: new Date(Date.now() - 30 * DAY_MS - 1000) },
    });

    expect((await me(cookie)).status).toBe(401);
  });

  it('продлевается на 7 дней, если прошло больше суток', async () => {
    const { user, cookie } = await signedIn();
    await ctx.prisma.session.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() + 5 * DAY_MS) },
    });

    expect((await me(cookie)).status).toBe(200);

    const left = (await sessionOf(user.id)).expiresAt.getTime() - Date.now();
    expect(left).toBeGreaterThan(7 * DAY_MS - 60_000);
    expect(left).toBeLessThanOrEqual(7 * DAY_MS);
  });

  it('не переписывается в базе чаще раза в сутки', async () => {
    const { user, cookie } = await signedIn();
    const expiresAt = new Date(Date.now() + 7 * DAY_MS - 60 * 60 * 1000);
    await ctx.prisma.session.updateMany({ where: { userId: user.id }, data: { expiresAt } });

    await me(cookie);

    expect((await sessionOf(user.id)).expiresAt).toEqual(expiresAt);
  });

  it('не продлевается дальше 30 дней от входа', async () => {
    const { user, cookie } = await signedIn();
    const createdAt = new Date(Date.now() - 27 * DAY_MS);
    await ctx.prisma.session.updateMany({
      where: { userId: user.id },
      data: { createdAt, expiresAt: new Date(Date.now() + DAY_MS) },
    });

    await me(cookie);

    expect((await sessionOf(user.id)).expiresAt).toEqual(
      new Date(createdAt.getTime() + 30 * DAY_MS),
    );
  });
});

describe('Смена пароля во время входа', () => {
  it('сессия по старому паролю не открывается, даже если смена ещё не зафиксирована', async () => {
    const user = await data.createUser();
    const changed = Promise.withResolvers<void>();
    const commit = Promise.withResolvers<void>();
    const change = ctx.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { passwordHash: 'new-test-hash' } });
      changed.resolve();
      await commit.promise;
    });
    await changed.promise;

    // пароль уже проверен по прежнему хешу, а смена идёт
    const attempt = ctx.app.get(SessionService).create(user.id, user.passwordHash!);
    setTimeout(() => commit.resolve(), 200);

    expect(await attempt).toBeNull();
    await change;
    expect(await ctx.prisma.session.count({ where: { userId: user.id } })).toBe(0);
  });
});

describe('POST /auth/logout', () => {
  it('удаляет сессию в базе и cookie в браузере', async () => {
    const { user, cookie } = await signedIn();

    const response = await logout(cookie);

    expect(response.status).toBe(204);
    expect(response.headers.getSetCookie()[0]).toMatch(
      /^__Host-wedding_session=;.*Path=\/;.*Expires=Thu, 01 Jan 1970.*Secure/,
    );
    expect(await ctx.prisma.session.count({ where: { userId: user.id } })).toBe(0);
    expect((await me(cookie)).status).toBe(401);
  });

  it('без сессии тоже отвечает 204', async () => {
    expect((await logout('')).status).toBe(204);
  });
});

describe('Источник изменяющего запроса', () => {
  const cases: [string, Record<string, string>, number][] = [
    ['Sec-Fetch-Site: same-origin', { 'sec-fetch-site': 'same-origin' }, 204],
    ['Sec-Fetch-Site: none', { 'sec-fetch-site': 'none' }, 204],
    ['Sec-Fetch-Site: same-site (соседний поддомен)', { 'sec-fetch-site': 'same-site' }, 403],
    ['Sec-Fetch-Site: cross-site', { 'sec-fetch-site': 'cross-site' }, 403],
    ['чужой Origin', { origin: 'https://other.example.test' }, 403],
    ['Origin: null', { origin: 'null' }, 403],
  ];

  it.each(cases)('%s → %i', async (_case, headers, status) => {
    const { cookie } = await signedIn();

    expect((await logout(cookie, headers)).status).toBe(status);
    // отклонённый запрос ничего не меняет
    expect((await me(cookie)).status).toBe(status === 204 ? 401 : 200);
  });

  it('Origin, совпадающий с Host, принимается', async () => {
    const { cookie } = await signedIn();

    expect((await logout(cookie, { origin: new URL(ctx.url).origin })).status).toBe(204);
  });

  it('чужой источник не может войти', async () => {
    const user = await data.createUser();

    const response = await login(ctx.url, user.email, TEST_PASSWORD, {
      'sec-fetch-site': 'cross-site',
    });

    expect(response.status).toBe(403);
    expect(response.headers.getSetCookie()).toEqual([]);
  });
});

describe('COOKIE_SECURE', () => {
  let insecure: TestApp;

  beforeAll(async () => {
    vi.stubEnv('COOKIE_SECURE', 'false');
    insecure = await startTestApp();
  });

  afterAll(async () => {
    await insecure.app.close();
    vi.unstubAllEnvs();
  });

  it('false даёт cookie без Secure и префикса, и с ней можно работать', async () => {
    const user = await data.createUser();

    const response = await login(insecure.url, user.email);
    const [cookie] = response.headers.getSetCookie();

    expect(cookie).toMatch(/^wedding_session=/);
    expect(cookie).not.toContain('Secure');
    const next = await fetch(`${insecure.url}/auth/me`, {
      headers: { cookie: sessionCookie(response) },
    });
    expect(next.status).toBe(200);
  });
});
