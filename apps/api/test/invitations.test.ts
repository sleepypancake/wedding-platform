import { randomUUID } from 'node:crypto';
import type { Guest, Household, Invitation, InvitationLink } from '@wedding/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashToken } from '../src/shared/secret-token.js';
import { call, login, sessionCookie, startTestApp, testData } from './helpers/test-app.js';

type TestApp = Awaited<ReturnType<typeof startTestApp>>;
type Who = 'couple' | 'planner' | 'admin' | 'stranger';

const SITE = 'https://site.example.test';
const TOKEN_IN_LINK = /^https:\/\/site\.example\.test(?:\/(\w+))?\/invite#([\w-]{43})$/;

let ctx: TestApp;
const data = testData(() => ctx.prisma);
const cookies = {} as Record<Who, string>;
let ours: string;
let theirs: string;

beforeAll(async () => {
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
  for (const weddingId of [ours, theirs]) {
    await ctx.prisma.weddingSettings.create({
      data: { weddingId, siteUrl: SITE, languages: ['ru', 'en'] },
    });
  }

  for (const [who, user] of Object.entries(users)) {
    cookies[who as Who] = sessionCookie(await login(ctx.url, user.email));
  }
});

beforeEach(async () => {
  await ctx.prisma.household.deleteMany({ where: { weddingId: { in: [ours, theirs] } } });
  await ctx.prisma.weddingSettings.updateMany({
    where: { weddingId: { in: [ours, theirs] } },
    data: { siteUrl: SITE, languages: ['ru', 'en'] },
  });
});

afterAll(async () => {
  await data.cleanUp();
  await ctx.app.close();
});

const send = <T = Record<string, unknown>>(
  who: Who | null,
  path: string,
  method = 'GET',
  body?: unknown,
  wedding = ours,
) =>
  call<T>(ctx.url, `/weddings/${wedding}${path}`, {
    method,
    body,
    cookie: who ? cookies[who] : undefined,
  });

const family = (
  name: string,
  guests: string[] = ['Иван', 'Маша'],
  weddingId = ours,
  locale?: string,
) =>
  ctx.prisma.household.create({
    data: {
      weddingId,
      name,
      locale,
      guests: { create: guests.map((firstName) => ({ firstName })) },
    },
    include: { guests: { orderBy: { createdAt: 'asc' } } },
  });

const invite = async (householdId: string, who: Who = 'couple') => {
  const response = await send<Invitation[]>(who, '/invitations', 'POST', { householdId });
  return response.body[0]!;
};

const submitRsvp = (invitationId: string, weddingId = ours) =>
  ctx.prisma.rSVP.create({
    data: { weddingId, invitationId, status: 'SUBMITTED', submittedAt: new Date() },
  });

// у GET тела быть не может
const bodyFor = (method: string) => (method === 'GET' ? undefined : {});

const tokenOf = async (invitationId: string) => {
  const link = await send<InvitationLink>('couple', `/invitations/${invitationId}/link`);
  return TOKEN_IN_LINK.exec(link.body.url)?.[2] ?? '';
};

describe('Доступ к приглашениям', () => {
  const routes: [string, string, string][] = [
    ['список', 'GET', '/invitations'],
    ['создание', 'POST', '/invitations'],
    ['все ссылки', 'GET', '/invitations/links'],
    ['ссылка', 'GET', `/invitations/${randomUUID()}/link`],
    ['новая ссылка', 'POST', `/invitations/${randomUUID()}/rotate`],
    ['отзыв', 'POST', `/invitations/${randomUUID()}/revoke`],
    ['восстановление', 'POST', `/invitations/${randomUUID()}/restore`],
    ['отметка «отправлено»', 'POST', `/invitations/${randomUUID()}/mark-sent`],
    ['изменение', 'PATCH', `/invitations/${randomUUID()}`],
  ];

  it.each(routes)('%s: без входа — 401', async (_name, method, path) => {
    expect((await send(null, path, method, bodyFor(method))).status).toBe(401);
  });

  it.each(routes)('%s: не участнику свадьба не раскрывается — 404', async (_name, method, path) => {
    expect((await send('stranger', path, method, bodyFor(method))).status).toBe(404);
  });

  it.each(['couple', 'planner', 'admin'] as const)('%s управляет приглашениями', async (who) => {
    const { id } = await family('Ивановы');

    const created = await send<Invitation[]>(who, '/invitations', 'POST', { householdId: id });
    expect(created.status).toBe(201);
    const [invitation] = created.body;
    expect(invitation).toMatchObject({ householdId: id, status: 'DRAFT', membersChanged: false });

    expect((await send<Invitation[]>(who, '/invitations')).body).toHaveLength(1);
    expect((await send(who, `/invitations/${invitation!.id}/link`)).status).toBe(200);
  });

  it('приглашение другой свадьбы — 404 для любой операции', async () => {
    const foreign = await family('Чужие', ['Чужой'], theirs);
    const created = await send<Invitation[]>(
      'stranger',
      '/invitations',
      'POST',
      {
        householdId: foreign.id,
      },
      theirs,
    );
    const id = created.body[0]!.id;

    for (const [method, path] of [
      ['GET', `/invitations/${id}/link`],
      ['POST', `/invitations/${id}/rotate`],
      ['POST', `/invitations/${id}/revoke`],
      ['POST', `/invitations/${id}/restore`],
      ['POST', `/invitations/${id}/mark-sent`],
      ['PATCH', `/invitations/${id}`],
    ] as const) {
      expect((await send('couple', path, method, bodyFor(method))).status).toBe(404);
    }
    expect((await send<Invitation[]>('couple', '/invitations')).body).toEqual([]);
    expect((await ctx.prisma.invitation.findUniqueOrThrow({ where: { id } })).status).toBe('DRAFT');
  });

  it('идентификатор не UUID — 404, а не 500', async () => {
    expect((await send('couple', '/invitations/not-an-id/link')).status).toBe(404);
  });
});

describe('Создание приглашений', () => {
  it('создаёт приглашение семье: состав — все гости семьи', async () => {
    const household = await family('Ивановы');

    const created = await send<Invitation[]>('couple', '/invitations', 'POST', {
      householdId: household.id,
    });

    expect(created.status).toBe(201);
    expect(created.body).toEqual([
      {
        id: expect.any(String),
        householdId: household.id,
        status: 'DRAFT',
        sentAt: null,
        openedAt: null,
        respondedAt: null,
        expiresAt: null,
        createdAt: expect.any(String),
        guestIds: expect.arrayContaining(household.guests.map(({ id }) => id)),
        membersChanged: false,
      },
    ]);
    expect(created.body[0]?.guestIds).toHaveLength(2);
  });

  it('второе приглашение той же семье — 409', async () => {
    const { id } = await family('Ивановы');
    await invite(id);

    const second = await send('couple', '/invitations', 'POST', { householdId: id });

    expect(second.status).toBe(409);
    expect(await ctx.prisma.invitation.count({ where: { householdId: id } })).toBe(1);
  });

  it('семья без гостей — 409', async () => {
    const { id } = await family('Пустая', []);

    expect((await send('couple', '/invitations', 'POST', { householdId: id })).status).toBe(409);
  });

  it('семья другой свадьбы — 404', async () => {
    const foreign = await family('Чужие', ['Чужой'], theirs);

    const response = await send('couple', '/invitations', 'POST', { householdId: foreign.id });

    expect(response.status).toBe(404);
    expect(await ctx.prisma.invitation.count({ where: { householdId: foreign.id } })).toBe(0);
  });

  it('«для всех семей» создаёт только недостающие и не делает дублей', async () => {
    const first = await family('Ивановы');
    const second = await family('Петровы', ['Пётр']);
    await family('Пустая', []);
    const other = await family('Чужие', ['Чужой'], theirs);
    await invite(first.id);

    const created = await send<Invitation[]>('couple', '/invitations', 'POST', {});
    const again = await send<Invitation[]>('couple', '/invitations', 'POST', {});

    expect(created.status).toBe(201);
    expect(created.body.map(({ householdId }) => householdId)).toEqual([second.id]);
    expect(again.body).toEqual([]);
    expect(await ctx.prisma.invitation.count({ where: { weddingId: ours } })).toBe(2);
    expect(await ctx.prisma.invitation.count({ where: { householdId: other.id } })).toBe(0);
  });

  it('одновременные «для всех» не создают дублей', async () => {
    await family('Ивановы');
    await family('Петровы', ['Пётр']);

    const results = await Promise.all([
      send('couple', '/invitations', 'POST', {}),
      send('couple', '/invitations', 'POST', {}),
      send('planner', '/invitations', 'POST', {}),
    ]);

    expect(results.map(({ status }) => status)).toEqual([201, 201, 201]);
    expect(await ctx.prisma.invitation.count({ where: { weddingId: ours } })).toBe(2);
  });

  it('токен в базе хранится хешем и шифртекстом, а не открытым значением', async () => {
    const { id } = await family('Ивановы');
    const invitation = await invite(id);
    const token = await tokenOf(invitation.id);

    const stored = await ctx.prisma.invitation.findUniqueOrThrow({ where: { id: invitation.id } });

    expect(token).toHaveLength(43);
    expect(stored.tokenHash).toBe(hashToken(token));
    expect(stored.tokenEncrypted).not.toContain(token);
    expect(JSON.stringify(invitation)).not.toContain(token);
  });
});

describe('Ссылка приглашения', () => {
  it('собирается из адреса сайта, языка семьи и токена', async () => {
    const { id } = await family('Ivanovs', ['Ivan'], ours, 'en');
    const invitation = await invite(id);

    const response = await send<InvitationLink>('couple', `/invitations/${invitation.id}/link`);

    expect(response.status).toBe(200);
    const match = TOKEN_IN_LINK.exec(response.body.url);
    expect(match?.[1]).toBe('en');
    expect(match?.[2]).toBe(await tokenOf(invitation.id));
  });

  it.each([
    ['язык не выбран', null],
    ['язык не из списка языков свадьбы', 'fr'],
  ])('%s — ссылка без языка', async (_case, locale) => {
    const { id } = await family('Ивановы', ['Иван'], ours, locale ?? undefined);
    const invitation = await invite(id);

    const { body } = await send<InvitationLink>('couple', `/invitations/${invitation.id}/link`);

    expect(body.url).toMatch(/^https:\/\/site\.example\.test\/invite#[\w-]{43}$/);
  });

  it('без адреса сайта — 409', async () => {
    const { id } = await family('Ивановы');
    const invitation = await invite(id);
    await ctx.prisma.weddingSettings.update({
      where: { weddingId: ours },
      data: { siteUrl: null },
    });

    expect((await send('couple', `/invitations/${invitation.id}/link`)).status).toBe(409);
    expect((await send('couple', '/invitations/links')).status).toBe(409);
  });

  it('у отозванного приглашения ссылки нет — 409', async () => {
    const { id } = await family('Ивановы');
    const invitation = await invite(id);
    await send('couple', `/invitations/${invitation.id}/revoke`, 'POST');

    expect((await send('couple', `/invitations/${invitation.id}/link`)).status).toBe(409);
  });

  it('если ключ шифрования сменился, ссылку показать нельзя — 409, а не 500', async () => {
    const { id } = await family('Ивановы');
    const invitation = await invite(id);
    await ctx.prisma.invitation.update({
      where: { id: invitation.id },
      data: { tokenEncrypted: 'v1.1.AAAA.AAAA.AAAA' },
    });

    expect((await send('couple', `/invitations/${invitation.id}/link`)).status).toBe(409);
  });

  it('все ссылки: только действующие приглашения своей свадьбы', async () => {
    const first = await family('Ивановы', ['Иван'], ours, 'ru');
    const second = await family('Петровы', ['Пётр']);
    const revoked = await family('Сидоровы', ['Сидор']);
    const a = await invite(first.id);
    const b = await invite(second.id);
    const c = await invite(revoked.id);
    await send('couple', `/invitations/${c.id}/revoke`, 'POST');
    const foreign = await family('Чужие', ['Чужой'], theirs);
    await send('stranger', '/invitations', 'POST', { householdId: foreign.id }, theirs);

    const { body } = await send<{ invitationId: string; url: string }[]>(
      'couple',
      '/invitations/links',
    );

    expect(body.map(({ invitationId }) => invitationId).sort()).toEqual([a.id, b.id].sort());
    expect(body.find(({ invitationId }) => invitationId === a.id)?.url).toContain('/ru/invite#');
  });
});

describe('Новая ссылка, отзыв, восстановление, «отправлено»', () => {
  it('новая ссылка отключает старую, а ответ остаётся', async () => {
    const { id } = await family('Ивановы');
    const invitation = await invite(id);
    const before = await tokenOf(invitation.id);
    await submitRsvp(invitation.id);
    await ctx.prisma.invitation.update({
      where: { id: invitation.id },
      data: { status: 'RESPONDED', sentAt: new Date(), openedAt: new Date() },
    });

    const rotated = await send<Invitation>(
      'couple',
      `/invitations/${invitation.id}/rotate`,
      'POST',
    );

    expect(rotated.status).toBe(200);
    expect(rotated.body).toMatchObject({ status: 'RESPONDED', sentAt: null, openedAt: null });
    expect(rotated.body.respondedAt).not.toBeNull();
    const after = await tokenOf(invitation.id);
    expect(after).not.toBe(before);
    expect(
      await ctx.prisma.invitation.findUnique({ where: { tokenHash: hashToken(before) } }),
    ).toBeNull();
    expect(await ctx.prisma.rSVP.count({ where: { invitationId: invitation.id } })).toBe(1);
  });

  it('новая ссылка без ответа возвращает приглашение в черновик', async () => {
    const { id } = await family('Ивановы');
    const invitation = await invite(id);
    await send('couple', `/invitations/${invitation.id}/mark-sent`, 'POST');

    const rotated = await send<Invitation>(
      'couple',
      `/invitations/${invitation.id}/rotate`,
      'POST',
    );

    expect(rotated.body.status).toBe('DRAFT');
  });

  it('у отозванного приглашения новую ссылку не выдать — 409', async () => {
    const { id } = await family('Ивановы');
    const invitation = await invite(id);
    await send('couple', `/invitations/${invitation.id}/revoke`, 'POST');

    expect((await send('couple', `/invitations/${invitation.id}/rotate`, 'POST')).status).toBe(409);
  });

  it.each([
    ['ответ отправлен', { responded: true, openedAt: true, sentAt: true }, 'RESPONDED'],
    ['ссылку открывали', { responded: false, openedAt: true, sentAt: true }, 'OPENED'],
    ['отмечено «отправлено»', { responded: false, openedAt: false, sentAt: true }, 'SENT'],
    ['ничего не было', { responded: false, openedAt: false, sentAt: false }, 'DRAFT'],
  ])('восстановление: %s — статус %s', async (_case, state, expected) => {
    const { id } = await family('Ивановы');
    const invitation = await invite(id);
    if (state.responded) await submitRsvp(invitation.id);
    await ctx.prisma.invitation.update({
      where: { id: invitation.id },
      data: {
        sentAt: state.sentAt ? new Date() : null,
        openedAt: state.openedAt ? new Date() : null,
      },
    });

    const revoked = await send<Invitation>(
      'couple',
      `/invitations/${invitation.id}/revoke`,
      'POST',
    );
    const restored = await send<Invitation>(
      'couple',
      `/invitations/${invitation.id}/restore`,
      'POST',
    );

    expect(revoked.body.status).toBe('REVOKED');
    expect(restored.body.status).toBe(expected);
  });

  it('отзыв и восстановление повторяются без ошибок', async () => {
    const { id } = await family('Ивановы');
    const invitation = await invite(id);

    expect((await send('couple', `/invitations/${invitation.id}/restore`, 'POST')).status).toBe(
      200,
    );
    await send('couple', `/invitations/${invitation.id}/revoke`, 'POST');
    const again = await send<Invitation>('couple', `/invitations/${invitation.id}/revoke`, 'POST');

    expect(again.body.status).toBe('REVOKED');
  });

  it('после отзыва семье можно создать новое приглашение, а старое — не восстановить', async () => {
    const { id } = await family('Ивановы');
    const old = await invite(id);
    await send('couple', `/invitations/${old.id}/revoke`, 'POST');

    const fresh = await send<Invitation[]>('couple', '/invitations', 'POST', { householdId: id });
    const restore = await send('couple', `/invitations/${old.id}/restore`, 'POST');

    expect(fresh.status).toBe(201);
    expect(restore.status).toBe(409);
    expect((await ctx.prisma.invitation.findUniqueOrThrow({ where: { id: old.id } })).status).toBe(
      'REVOKED',
    );
  });

  it('«отправлено» ставит статус один раз и не понижает открытое', async () => {
    const { id } = await family('Ивановы');
    const invitation = await invite(id);

    const sent = await send<Invitation>(
      'couple',
      `/invitations/${invitation.id}/mark-sent`,
      'POST',
    );
    await ctx.prisma.invitation.update({
      where: { id: invitation.id },
      data: { status: 'OPENED', openedAt: new Date() },
    });
    const again = await send<Invitation>(
      'couple',
      `/invitations/${invitation.id}/mark-sent`,
      'POST',
    );

    expect(sent.body.status).toBe('SENT');
    expect(again.body.status).toBe('OPENED');
    expect(again.body.sentAt).toBe(sent.body.sentAt);
  });
});

describe('Состав приглашения', () => {
  it('новый гость семьи попадает в приглашение, и состав помечается изменённым', async () => {
    const household = await family('Ивановы');
    const invitation = await invite(household.id);

    const guest = await send<Guest>('couple', `/households/${household.id}/guests`, 'POST', {
      firstName: 'Анна',
    });

    const { body } = await send<Invitation[]>('couple', '/invitations');
    expect(body[0]?.guestIds).toContain(guest.body.id);
    expect(body[0]).toMatchObject({ id: invitation.id, membersChanged: true });
  });

  it('гость, перенесённый в семью, входит в её приглашение, а из прежнего выходит', async () => {
    const from = await family('Ивановы');
    const to = await family('Петровы', ['Пётр']);
    const fromInvitation = await invite(from.id);
    const toInvitation = await invite(to.id);
    const moving = from.guests[0]!;

    const moved = await send<Guest>('couple', `/guests/${moving.id}`, 'PATCH', {
      householdId: to.id,
    });

    expect(moved.status).toBe(200);
    const byId = Object.fromEntries(
      (await send<Invitation[]>('couple', '/invitations')).body.map((item) => [item.id, item]),
    );
    expect(byId[fromInvitation.id]).toMatchObject({ membersChanged: true });
    expect(byId[fromInvitation.id]?.guestIds).not.toContain(moving.id);
    expect(byId[toInvitation.id]?.guestIds).toContain(moving.id);
    expect(byId[toInvitation.id]?.membersChanged).toBe(true);
  });

  it('перенос без приглашений работает как раньше', async () => {
    const from = await family('Ивановы');
    const to = await family('Петровы', ['Пётр']);

    const moved = await send('couple', `/guests/${from.guests[0]!.id}`, 'PATCH', {
      householdId: to.id,
    });

    expect(moved.status).toBe(200);
  });

  it('удалённый гость выходит из приглашения, ответ за него исчезает', async () => {
    const household = await family('Ивановы');
    const invitation = await invite(household.id);
    const gone = household.guests[0]!;
    const rsvp = await submitRsvp(invitation.id);
    await ctx.prisma.rSVPGuestResponse.create({
      data: {
        weddingId: ours,
        rsvpId: rsvp.id,
        invitationId: invitation.id,
        guestId: gone.id,
        attendanceStatus: 'ACCEPTED',
      },
    });

    expect((await send('couple', `/guests/${gone.id}`, 'DELETE')).status).toBe(204);

    const { body } = await send<Invitation[]>('couple', '/invitations');
    expect(body[0]?.guestIds).not.toContain(gone.id);
    expect(body[0]?.membersChanged).toBe(true);
    expect(await ctx.prisma.rSVPGuestResponse.count({ where: { rsvpId: rsvp.id } })).toBe(0);
  });

  it('удаление несуществующего гостя — 404', async () => {
    expect((await send('couple', `/guests/${randomUUID()}`, 'DELETE')).status).toBe(404);
  });

  it('семья удаляется вместе с приглашением', async () => {
    const household = await family('Ивановы');
    await invite(household.id);

    await send('couple', `/households/${household.id}`, 'DELETE');

    expect(await ctx.prisma.invitation.count({ where: { weddingId: ours } })).toBe(0);
  });

  it('«+1» в ответе снимается, когда гостю он больше не разрешён', async () => {
    const household = await family('Одинокий', ['Иван']);
    const guest = household.guests[0]!;
    await ctx.prisma.guest.update({ where: { id: guest.id }, data: { plusOneAllowed: true } });
    const invitation = await invite(household.id);
    const rsvp = await submitRsvp(invitation.id);
    await ctx.prisma.rSVPGuestResponse.create({
      data: {
        weddingId: ours,
        rsvpId: rsvp.id,
        invitationId: invitation.id,
        guestId: guest.id,
        attendanceStatus: 'ACCEPTED',
        plusOne: true,
        plusOneName: 'Спутница',
      },
    });

    await send('couple', `/households/${household.id}/guests`, 'POST', { firstName: 'Второй' });

    const response = await ctx.prisma.rSVPGuestResponse.findFirstOrThrow({
      where: { rsvpId: rsvp.id },
    });
    expect(response).toMatchObject({ plusOne: false, plusOneName: null });
  });

  it('PATCH меняет состав и срок, а отметку «состав изменился» снимает', async () => {
    const household = await family('Ивановы', ['Иван', 'Маша', 'Пётр']);
    const invitation = await invite(household.id);
    await send('couple', `/households/${household.id}/guests`, 'POST', { firstName: 'Анна' });
    const keep = household.guests.slice(0, 2).map(({ id }) => id);

    const updated = await send<Invitation>('couple', `/invitations/${invitation.id}`, 'PATCH', {
      guestIds: keep,
      expiresAt: '2027-06-01T00:00:00Z',
    });

    expect(updated.status).toBe(200);
    expect(updated.body.guestIds.sort()).toEqual(keep.sort());
    expect(updated.body).toMatchObject({
      membersChanged: false,
      expiresAt: '2027-06-01T00:00:00.000Z',
    });
    const cleared = await send<Invitation>('couple', `/invitations/${invitation.id}`, 'PATCH', {
      expiresAt: null,
    });
    expect(cleared.body.expiresAt).toBeNull();
  });

  it('в приглашение нельзя добавить гостя чужой семьи или свадьбы — 400', async () => {
    const household = await family('Ивановы');
    const other = await family('Петровы', ['Пётр']);
    const foreign = await family('Чужие', ['Чужой'], theirs);
    const invitation = await invite(household.id);

    for (const guest of [other.guests[0]!, foreign.guests[0]!]) {
      const response = await send('couple', `/invitations/${invitation.id}`, 'PATCH', {
        guestIds: [household.guests[0]!.id, guest.id],
      });
      expect(response.status).toBe(400);
    }
    expect(
      await ctx.prisma.invitationMember.count({ where: { invitationId: invitation.id } }),
    ).toBe(2);
  });

  it('пустой состав и отозванное приглашение отклоняются', async () => {
    const household = await family('Ивановы');
    const invitation = await invite(household.id);

    expect(
      (await send('couple', `/invitations/${invitation.id}`, 'PATCH', { guestIds: [] })).status,
    ).toBe(400);
    await send('couple', `/invitations/${invitation.id}/revoke`, 'POST');
    expect(
      (await send('couple', `/invitations/${invitation.id}`, 'PATCH', { expiresAt: null })).status,
    ).toBe(409);
  });
});

describe('Список семей показывает язык', () => {
  it('язык семьи сохраняется и отдаётся', async () => {
    const created = await send<Household>('couple', '/households', 'POST', {
      name: 'Smiths',
      locale: 'en',
      guests: [{ firstName: 'John' }],
    });
    const cleared = await send<Household>('couple', `/households/${created.body.id}`, 'PATCH', {
      locale: '',
    });

    expect(created.body.locale).toBe('en');
    expect(cleared.body.locale).toBeNull();
    expect(
      (await send('couple', '/households', 'POST', { name: 'X', locale: 'Русский' })).status,
    ).toBe(400);
  });
});
