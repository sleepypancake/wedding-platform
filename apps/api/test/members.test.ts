import { createHash, randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { AccountLink, AddMemberResponse, WeddingMember } from '@wedding/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runCommand } from '../src/cli/run-command.js';
import { ACCOUNT_LINK_TTL_MS } from '../src/modules/auth/account-link.service.js';
import { LOGIN_ATTEMPTS_PER_IP } from '../src/modules/auth/login-throttle.js';
import {
  call,
  login,
  sessionCookie,
  startTestApp,
  TEST_PASSWORD,
  testData,
} from './helpers/test-app.js';

type TestApp = Awaited<ReturnType<typeof startTestApp>>;
type Who = 'couple' | 'planner' | 'admin' | 'stranger';

const NEW_PASSWORD = 'another-test-password';

// приложение на каждый тест: счётчики попыток живут в памяти процесса
let ctx: TestApp;
const data = testData(() => ctx.prisma);
let cookies: Record<Who, string>;
let userIds: Record<Who, string>;
let ours: string;
let theirs: string;

beforeEach(async () => {
  ctx = await startTestApp();
  const users = {
    couple: await data.createUser(),
    planner: await data.createUser(),
    admin: await data.createUser({ platformAdmin: true }),
    stranger: await data.createUser(),
  };
  ours = (
    await data.createWedding([
      { userId: users.couple.id, role: 'COUPLE' },
      { userId: users.planner.id, role: 'PLANNER' },
    ])
  ).id;
  theirs = (await data.createWedding([{ userId: users.stranger.id, role: 'COUPLE' }])).id;
  cookies = {} as Record<Who, string>;
  userIds = {} as Record<Who, string>;
  for (const [who, user] of Object.entries(users)) {
    cookies[who as Who] = sessionCookie(await login(ctx.url, user.email));
    userIds[who as Who] = user.id;
  }
});

afterEach(async () => {
  vi.restoreAllMocks();
  await data.cleanUp();
  await ctx.app.close();
});

const send = <T = Record<string, unknown>>(
  who: Who,
  path: string,
  method = 'GET',
  body?: unknown,
) => call<T>(ctx.url, path, { method, body, cookie: cookies[who] });

const add = (email: string, role = 'PLANNER', wedding = ours, who: Who = 'admin') =>
  send<AddMemberResponse>(who, `/weddings/${wedding}/members`, 'POST', { email, role });

const newLink = (memberId: string, who: Who = 'admin', wedding = ours) =>
  send<AccountLink>(who, `/weddings/${wedding}/members/${memberId}/link`, 'POST');

const remove = (memberId: string, who: Who = 'admin', wedding = ours) =>
  send(who, `/weddings/${wedding}/members/${memberId}`, 'DELETE');

const accept = (token: string, password = NEW_PASSWORD) =>
  call<{ email: string }>(ctx.url, '/auth/accept-link', {
    method: 'POST',
    body: { token, password },
  });

const memberOf = async (who: Who, wedding = ours) =>
  ctx.prisma.weddingMember.findUniqueOrThrow({
    where: { weddingId_userId: { weddingId: wedding, userId: userIds[who] } },
  });

async function invited() {
  const email = data.newEmail();
  const { body } = await add(email);
  return { email, member: body.member, token: body.link!.token };
}

describe('Добавление участника', () => {
  it('новому email заводит запись без пароля и выдаёт ссылку на 72 часа', async () => {
    const email = data.newEmail();
    const before = Date.now();

    const response = await add(` ${email.toUpperCase()} `, 'COUPLE');

    expect(response.status).toBe(201);
    expect(response.body.member).toEqual({
      id: expect.any(String),
      email,
      role: 'COUPLE',
      hasPassword: false,
    });
    const { token, expiresAt } = response.body.link!;
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(Date.parse(expiresAt) - before).toBeGreaterThanOrEqual(ACCOUNT_LINK_TTL_MS);
    expect(Date.parse(expiresAt) - before).toBeLessThan(ACCOUNT_LINK_TTL_MS + 60_000);
    const stored = await ctx.prisma.accountLink.findFirstOrThrow({ where: { user: { email } } });
    expect(stored.tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
  });

  it('без пароля вход отвечает так же, как для неизвестного email', async () => {
    const { email } = await invited();

    const passwordless = await login(ctx.url, email);
    const unknown = await login(ctx.url, 'nobody@example.test');

    expect(passwordless.status).toBe(401);
    expect(await passwordless.json()).toEqual(await unknown.json());
  });

  it('тому, у кого пароль уже есть, ссылка не выдаётся', async () => {
    const stranger = await ctx.prisma.user.findUniqueOrThrow({ where: { id: userIds.stranger } });

    const response = await add(stranger.email);

    expect(response.body).toMatchObject({ member: { hasPassword: true }, link: null });
  });

  it('администратору платформы ссылки не выдаются', async () => {
    const admin = await ctx.prisma.user.findUniqueOrThrow({ where: { id: userIds.admin } });

    const response = await add(admin.email);

    expect(response.body.link).toBeNull();
    expect((await newLink(response.body.member.id)).status).toBe(409);
  });

  it('повторно того же не добавляет', async () => {
    const { email } = await invited();

    expect((await add(email, 'COUPLE')).status).toBe(409);
  });

  it('некорректные email и роль — 400', async () => {
    expect((await add('test-user')).status).toBe(400);
    expect((await add(data.newEmail(), 'PLATFORM_ADMIN')).status).toBe(400);
  });
});

describe('Права на участников', () => {
  it.each([
    ['admin', 200],
    ['couple', 200],
    ['planner', 403],
    ['stranger', 404],
  ] as const)('%s: список — %i', async (who, expected) => {
    expect((await send(who, `/weddings/${ours}/members`)).status).toBe(expected);
  });

  it('в списке только участники этой свадьбы', async () => {
    const { body } = await send<WeddingMember[]>('couple', `/weddings/${ours}/members`);

    expect(body.map(({ role }) => role)).toEqual(['COUPLE', 'PLANNER']);
  });

  it('пара не может добавить участника, сменить роль и выдать ссылку', async () => {
    const planner = await memberOf('planner');

    expect((await add(data.newEmail(), 'PLANNER', ours, 'couple')).status).toBe(403);
    const patch = await send('couple', `/weddings/${ours}/members/${planner.id}`, 'PATCH', {
      role: 'COUPLE',
    });
    expect(patch.status).toBe(403);
    expect((await newLink(planner.id, 'couple')).status).toBe(403);
  });

  it('пара удаляет организатора, и тот сразу теряет доступ', async () => {
    const planner = await memberOf('planner');

    expect((await remove(planner.id, 'couple')).status).toBe(204);

    expect((await send('planner', `/weddings/${ours}`)).status).toBe(404);
  });

  it('пара не может удалить пару, в том числе себя', async () => {
    const couple = await memberOf('couple');
    const second = await add(data.newEmail(), 'COUPLE');

    expect((await remove(couple.id, 'couple')).status).toBe(403);
    expect((await remove(second.body.member.id, 'couple')).status).toBe(403);
  });

  it('организатор никого не удаляет', async () => {
    expect((await remove((await memberOf('couple')).id, 'planner')).status).toBe(403);
  });

  it('администратор меняет роль и удаляет пару', async () => {
    const couple = await memberOf('couple');

    const patch = await send('admin', `/weddings/${ours}/members/${couple.id}`, 'PATCH', {
      role: 'PLANNER',
    });

    expect(patch).toMatchObject({ status: 200, body: { role: 'PLANNER' } });
    expect((await remove(couple.id)).status).toBe(204);
  });

  it('участник другой свадьбы через адрес этой — 404', async () => {
    const foreign = await memberOf('stranger', theirs);

    for (const id of [foreign.id, randomUUID(), 'not-a-uuid']) {
      expect((await remove(id, 'couple')).status).toBe(404);
      expect((await remove(id)).status).toBe(404);
      expect((await newLink(id)).status).toBe(404);
      const patch = await send('admin', `/weddings/${ours}/members/${id}`, 'PATCH', {
        role: 'PLANNER',
      });
      expect(patch.status).toBe(404);
    }
    expect((await memberOf('stranger', theirs)).role).toBe('COUPLE');
  });
});

describe('Ссылка для пароля', () => {
  it('задаёт пароль, после чего можно войти', async () => {
    const { email, token } = await invited();

    const response = await accept(token);

    expect(response).toEqual({ status: 200, body: { email } });
    expect((await login(ctx.url, email, NEW_PASSWORD)).status).toBe(200);
    const list = await send<WeddingMember[]>('admin', `/weddings/${ours}/members`);
    expect(list.body.find((member) => member.email === email)?.hasPassword).toBe(true);
  });

  it('одноразовая', async () => {
    const { email, token } = await invited();
    await accept(token);

    expect((await accept(token, 'third-test-password')).status).toBe(410);
    expect((await login(ctx.url, email, NEW_PASSWORD)).status).toBe(200);
  });

  it('при двух одновременных запросах срабатывает один раз', async () => {
    const { token } = await invited();

    const responses = await Promise.all([accept(token), accept(token)]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 410]);
  });

  it('истекает', async () => {
    const { email, token } = await invited();
    await ctx.prisma.accountLink.updateMany({
      where: { user: { email } },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    expect((await accept(token)).status).toBe(410);
  });

  it('новая отменяет прежнюю', async () => {
    const { member, token } = await invited();

    const next = await newLink(member.id);

    expect(next.status).toBe(201);
    expect((await accept(token)).status).toBe(410);
    expect((await accept(next.body.token)).status).toBe(200);
  });

  it('служит сбросом пароля и завершает сессии', async () => {
    const planner = await memberOf('planner');
    const { body: link } = await newLink(planner.id);
    expect((await send('planner', '/auth/me')).status).toBe(401);
    const { email } = await ctx.prisma.user.findUniqueOrThrow({ where: { id: userIds.planner } });
    // прежний пароль действует, пока ссылкой не воспользовались
    const session = sessionCookie(await login(ctx.url, email, TEST_PASSWORD));

    await accept(link.token);

    expect((await call(ctx.url, '/auth/me', { cookie: session })).status).toBe(401);
    expect((await login(ctx.url, email, TEST_PASSWORD)).status).toBe(401);
    expect((await login(ctx.url, email, NEW_PASSWORD)).status).toBe(200);
  });

  it('не действует, если человек стал администратором платформы', async () => {
    const { email, token } = await invited();
    const { id } = await ctx.prisma.user.findUniqueOrThrow({ where: { email } });
    await ctx.prisma.platformRole.create({ data: { userId: id, role: 'PLATFORM_ADMIN' } });

    expect((await accept(token)).status).toBe(410);
  });

  it('отменяется командой user:password', async () => {
    const { email, token } = await invited();

    await runCommand(['user:password', '--email', email], {
      prisma: ctx.prisma,
      readPassword: async () => TEST_PASSWORD,
    });

    expect((await accept(token)).status).toBe(410);
    expect((await login(ctx.url, email, TEST_PASSWORD)).status).toBe(200);
  });

  it('отменяется, когда человека убрали из всех свадеб', async () => {
    const { member, token } = await invited();

    await remove(member.id);

    expect((await accept(token)).status).toBe(410);
  });

  it('сохраняется, пока человек участвует в другой свадьбе', async () => {
    const email = data.newEmail();
    const first = await add(email);
    const second = await add(email, 'PLANNER', theirs);

    await remove(first.body.member.id);

    expect((await accept(second.body.link!.token)).status).toBe(200);
  });

  it('короткий пароль не принимает и ссылку не тратит', async () => {
    const { token } = await invited();

    expect((await accept(token, 'short')).status).toBe(400);
    expect((await accept(token)).status).toBe(200);
  });

  it('не повторяет токен и пароль в ошибках и логах', async () => {
    const error = vi.spyOn(Logger.prototype, 'error');
    const warn = vi.spyOn(Logger.prototype, 'warn');
    const post = (body: string) =>
      fetch(`${ctx.url}/auth/accept-link`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      });

    const responses = await Promise.all([
      post('{"token":secret-token-value}'),
      post(`{"token":"${'secret-token-value'.repeat(10)}","password":"secret-value-123"}`),
      post('{"token":"secret-token-value","password":"secret"}'),
      post('{"token":"secret-token-value","password":"secret-value-123"}'),
    ]);

    expect(responses.map(({ status }) => status)).toEqual([400, 400, 400, 410]);
    for (const response of responses) {
      expect(await response.text()).not.toContain('secret');
    }
    expect(JSON.stringify([error.mock.calls, warn.mock.calls])).not.toContain('secret');
  });

  it('ограничивает число попыток по IP, а не общим счётчиком email', async () => {
    // вход уже израсходовал часть лимита по IP только для /auth/login
    for (let attempt = 0; attempt < LOGIN_ATTEMPTS_PER_IP; attempt += 1) {
      expect((await accept('unknown-token')).status).toBe(410);
    }

    expect((await accept('unknown-token')).status).toBe(429);
  });

  it('чужой источник не принимается', async () => {
    const { token } = await invited();

    const response = await fetch(`${ctx.url}/auth/accept-link`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' },
      body: JSON.stringify({ token, password: NEW_PASSWORD }),
    });

    expect(response.status).toBe(403);
  });
});
