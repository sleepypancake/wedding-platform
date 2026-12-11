import { Reflector } from '@nestjs/core';
import type { GuestInvitation, HouseholdResponse, RsvpHistory } from '@wedding/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RequirePermission } from '../src/modules/access/require-permission.decorator.js';
import { RsvpAdminController } from '../src/modules/rsvp/rsvp-admin.controller.js';
import { createToken, hashToken } from '../src/shared/secret-token.js';
import { call, login, sessionCookie, startTestApp, testData } from './helpers/test-app.js';

// Ответ за семью из админки (ADR-02 rsvp-site) и история правок (ADR-03 rsvp-site)

type TestApp = Awaited<ReturnType<typeof startTestApp>>;
type Who = 'couple' | 'planner' | 'admin' | 'stranger';

let ctx: TestApp;
const data = testData(() => ctx.prisma);
const cookies = {} as Record<Who, string>;
const emails = {} as Record<Who, string>;
const userIds = {} as Record<Who, string>;
let ours: string;
let theirs: string;

const ids = {} as { anna: string; boris: string; menu: string; allergy: string };
let invitationId: string;
let foreignInvitationId: string;
let token: string;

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
  for (const [who, user] of Object.entries(users)) {
    cookies[who as Who] = sessionCookie(await login(ctx.url, user.email));
    emails[who as Who] = user.email;
    userIds[who as Who] = user.id;
  }
});

afterAll(async () => {
  await data.cleanUp();
  await ctx.app.close();
});

async function invite(weddingId: string, name: string, firstNames: string[], bearer: string) {
  const household = await ctx.prisma.household.create({
    data: {
      weddingId,
      name,
      contactEmail: 'family@example.test',
      guests: {
        create: firstNames.map((firstName, index) => ({
          firstName,
          plusOneAllowed: index === 0,
          createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, index)),
        })),
      },
    },
    include: { guests: { orderBy: { createdAt: 'asc' } } },
  });
  const invitation = await ctx.prisma.invitation.create({
    data: {
      weddingId,
      householdId: household.id,
      tokenHash: hashToken(bearer),
      tokenEncrypted: 'test-token',
      status: 'SENT',
      sentAt: new Date('2026-11-01T10:00:00Z'),
      openedAt: new Date('2026-11-02T10:00:00Z'),
    },
  });
  await ctx.prisma.invitationMember.createMany({
    data: household.guests.map((guest) => ({
      weddingId,
      householdId: household.id,
      invitationId: invitation.id,
      guestId: guest.id,
    })),
  });
  return { invitation, guests: household.guests };
}

beforeEach(async () => {
  await ctx.prisma.household.deleteMany({ where: { weddingId: { in: [ours, theirs] } } });
  await ctx.prisma.rSVPQuestion.deleteMany({ where: { weddingId: { in: [ours, theirs] } } });
  await ctx.prisma.weddingSettings.deleteMany({ where: { weddingId: { in: [ours, theirs] } } });
  await ctx.prisma.weddingSettings.create({ data: { weddingId: ours, languages: ['ru', 'en'] } });

  token = createToken();
  const family = await invite(ours, 'Семья Примеровых', ['Анна', 'Борис'], token);
  invitationId = family.invitation.id;
  ids.anna = family.guests[0]!.id;
  ids.boris = family.guests[1]!.id;
  foreignInvitationId = (await invite(theirs, 'Чужие', ['Чужой'], createToken())).invitation.id;

  ids.menu = (
    await ctx.prisma.rSVPQuestion.create({
      data: {
        weddingId: ours,
        key: 'menu',
        label: { ru: 'Питание' },
        type: 'SINGLE_CHOICE',
        scope: 'GUEST',
        isRequired: true,
        config: {
          options: [
            { value: 'standard', label: { ru: 'Обычное' } },
            { value: 'vegan', label: { ru: 'Веганское' } },
          ],
        },
      },
    })
  ).id;
  ids.allergy = (
    await ctx.prisma.rSVPQuestion.create({
      data: {
        weddingId: ours,
        key: 'allergy',
        label: { ru: 'Аллергии' },
        type: 'TEXTAREA',
        scope: 'HOUSEHOLD',
        isRequired: true,
        sortOrder: 1,
      },
    })
  ).id;
});

const path = (wedding = ours, invitation = invitationId) =>
  `/weddings/${wedding}/invitations/${invitation}/rsvp`;

const answerAs = (who: Who | null, body: unknown, wedding = ours, invitation = invitationId) =>
  call<HouseholdResponse & { message?: unknown }>(ctx.url, path(wedding, invitation), {
    method: 'PUT',
    cookie: who ? cookies[who] : undefined,
    body,
  });

const historyOf = (who: Who | null = 'couple', wedding = ours, invitation = invitationId) =>
  call<RsvpHistory>(ctx.url, `${path(wedding, invitation)}/history`, {
    cookie: who ? cookies[who] : undefined,
  });

const guestSubmit = async (body: unknown) => {
  const response = await fetch(`${ctx.url}/guest/rsvp`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as GuestInvitation };
};

// По телефону: Анна придёт со спутником, Борис нет; на обязательные вопросы ответа нет
const byPhone = () => ({
  guests: [
    { guestId: ids.anna, attendance: 'ACCEPTED', plusOne: true, plusOneName: 'Спутник' },
    { guestId: ids.boris, attendance: 'DECLINED' },
  ],
  answers: [],
});

const fullAnswer = () => ({
  guests: [
    { guestId: ids.anna, attendance: 'ACCEPTED' },
    { guestId: ids.boris, attendance: 'ACCEPTED' },
  ],
  answers: [
    { questionId: ids.menu, guestId: ids.anna, value: 'standard' },
    { questionId: ids.menu, guestId: ids.boris, value: 'vegan' },
    { questionId: ids.allergy, guestId: null, value: 'Орехи' },
  ],
});

describe('PUT /weddings/:weddingId/invitations/:invitationId/rsvp', () => {
  it('маршрут требует guests.edit, история — guests.view', () => {
    const reflector = new Reflector();
    const proto = RsvpAdminController.prototype;

    expect(reflector.get(RequirePermission, proto.submit)).toBe('guests.edit');
    expect(reflector.get(RequirePermission, proto.history)).toBe('guests.view');
  });

  it.each(['couple', 'planner', 'admin'] as const)(
    '%s отвечает за семью без обязательных вопросов',
    async (who) => {
      const response = await answerAs(who, byPhone());

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        invitationId,
        status: 'RESPONDED',
        guests: [
          {
            guestId: ids.anna,
            attendance: 'ACCEPTED',
            plusOneAllowed: true,
            plusOne: true,
            plusOneName: 'Спутник',
          },
          { guestId: ids.boris, attendance: 'DECLINED', plusOneAllowed: false, plusOne: false },
        ],
        answers: [],
      });
      expect(response.body.submittedAt).not.toBeNull();
    },
  );

  it('срок ответа прошёл: гость уже не может, пара — может', async () => {
    await ctx.prisma.weddingSettings.update({
      where: { weddingId: ours },
      data: { rsvpDeadline: new Date(Date.now() - 60_000) },
    });

    expect((await guestSubmit(fullAnswer())).status).toBe(409);
    expect((await answerAs('couple', byPhone())).status).toBe(200);
  });

  it('«отправлено» и «открыто» не трогаются, отметка «состав изменился» снимается', async () => {
    await ctx.prisma.invitation.update({
      where: { id: invitationId },
      data: { membersChangedAt: new Date() },
    });
    const before = await ctx.prisma.invitation.findUniqueOrThrow({ where: { id: invitationId } });

    const response = await answerAs('planner', byPhone());

    const after = await ctx.prisma.invitation.findUniqueOrThrow({ where: { id: invitationId } });
    expect(response.body.membersChanged).toBe(false);
    expect(after.status).toBe('RESPONDED');
    expect(after.membersChangedAt).toBeNull();
    expect(after.sentAt).toEqual(before.sentAt);
    expect(after.openedAt).toEqual(before.openedAt);
  });

  it('остальные правила анкеты те же: «+1» без разрешения и негодный вариант — 400', async () => {
    const plusOne = await answerAs('couple', {
      guests: [
        { guestId: ids.anna, attendance: 'DECLINED' },
        { guestId: ids.boris, attendance: 'ACCEPTED', plusOne: true },
      ],
      answers: [],
    });
    const option = await answerAs('couple', {
      ...fullAnswer(),
      answers: [{ questionId: ids.menu, guestId: ids.anna, value: 'soup' }],
    });
    const missing = await answerAs('couple', {
      guests: [{ guestId: ids.anna, attendance: 'DECLINED' }],
      answers: [],
    });

    for (const response of [plusOne, option, missing]) expect(response.status).toBe(400);
    expect(await ctx.prisma.rSVP.count({ where: { invitationId } })).toBe(0);
  });

  it('отозванное приглашение — 409, ответ не пишется', async () => {
    await ctx.prisma.invitation.update({
      where: { id: invitationId },
      data: { status: 'REVOKED' },
    });

    expect((await answerAs('couple', byPhone())).status).toBe(409);
    expect(await ctx.prisma.rSVP.count({ where: { invitationId } })).toBe(0);
  });

  it('приглашение чужой свадьбы и несуществующее — 404', async () => {
    expect((await answerAs('couple', byPhone(), ours, foreignInvitationId)).status).toBe(404);
    expect(
      (await answerAs('couple', byPhone(), ours, '00000000-0000-4000-8000-000000000000')).status,
    ).toBe(404);
    expect((await answerAs('couple', byPhone(), ours, 'not-a-uuid')).status).toBe(404);
    expect(await ctx.prisma.rSVP.count({ where: { invitationId: foreignInvitationId } })).toBe(0);
  });

  it('без входа — 401, не участнику — 404, запрос с чужого сайта — 403', async () => {
    expect((await answerAs(null, byPhone())).status).toBe(401);
    expect((await answerAs('stranger', byPhone())).status).toBe(404);

    const crossSite = await fetch(`${ctx.url}${path()}`, {
      method: 'PUT',
      headers: {
        cookie: cookies.couple,
        'content-type': 'application/json',
        'sec-fetch-site': 'cross-site',
      },
      body: JSON.stringify(byPhone()),
    });
    expect(crossSite.status).toBe(403);
    expect(await ctx.prisma.rSVP.count({ where: { invitationId } })).toBe(0);
  });

  it('гость по ссылке видит ответ, внесённый парой, и до срока может его поправить', async () => {
    await answerAs('couple', byPhone());

    const view = await fetch(`${ctx.url}/guest/invitation`, {
      headers: { authorization: `Bearer ${token}` },
    });
    const invitation = (await view.json()) as GuestInvitation;
    expect(invitation.response?.guests).toEqual(
      expect.arrayContaining([
        { guestId: ids.anna, attendance: 'ACCEPTED', plusOne: true, plusOneName: 'Спутник' },
      ]),
    );

    expect((await guestSubmit(fullAnswer())).status).toBe(200);
  });
});

describe('GET /weddings/:weddingId/invitations/:invitationId/rsvp/history', () => {
  it('без ответа — пустой список', async () => {
    const response = await historyOf();

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it('версии от новых к старым: гость по ссылке и участник с email', async () => {
    await guestSubmit(fullAnswer());
    await answerAs('planner', byPhone());

    const response = await historyOf('couple');

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(2);
    const [latest, first] = response.body;
    expect(latest).toMatchObject({ source: 'ADMIN', author: emails.planner });
    expect(latest?.snapshot.guests).toEqual(
      [
        { guestId: ids.anna, attendance: 'ACCEPTED', plusOne: true, plusOneName: 'Спутник' },
        { guestId: ids.boris, attendance: 'DECLINED', plusOne: false, plusOneName: null },
      ].sort((a, b) => a.guestId.localeCompare(b.guestId)),
    );
    expect(first).toMatchObject({ source: 'GUEST', author: null });
    expect(first?.snapshot.answers).toHaveLength(3);
    expect(new Date(latest!.createdAt) >= new Date(first!.createdAt)).toBe(true);
  });

  it('повтор того же ответа версии не добавляет', async () => {
    await answerAs('couple', byPhone());
    await answerAs('couple', byPhone());
    await answerAs('planner', byPhone());

    expect((await historyOf()).body).toHaveLength(1);
  });

  it('удалённый участник — автор null, версия остаётся', async () => {
    const leaving = await data.createUser();
    await ctx.prisma.weddingMember.create({
      data: { weddingId: ours, userId: leaving.id, role: 'PLANNER' },
    });
    const cookie = sessionCookie(await login(ctx.url, leaving.email));
    const saved = await call(ctx.url, path(), { method: 'PUT', cookie, body: byPhone() });
    expect(saved.status).toBe(200);

    await ctx.prisma.user.delete({ where: { id: leaving.id } });

    expect((await historyOf()).body).toEqual([
      expect.objectContaining({ source: 'ADMIN', author: null }),
    ]);
  });

  it('запись до появления истории — без автора и источника', async () => {
    const rsvp = await ctx.prisma.rSVP.create({
      data: { weddingId: ours, invitationId, status: 'SUBMITTED', submittedAt: new Date() },
    });
    await ctx.prisma.rSVPHistory.create({
      data: {
        rsvpId: rsvp.id,
        snapshot: { submittedAt: '2026-11-01T10:00:00.000Z', guests: [], answers: [] },
      },
    });

    expect((await historyOf()).body).toEqual([
      expect.objectContaining({ source: null, author: null }),
    ]);
  });

  it('без токенов, контактов и заметок; не больше 100 версий', async () => {
    const rsvp = await ctx.prisma.rSVP.create({
      data: { weddingId: ours, invitationId, status: 'SUBMITTED', submittedAt: new Date() },
    });
    await ctx.prisma.rSVPHistory.createMany({
      data: Array.from({ length: 105 }, (_, index) => ({
        rsvpId: rsvp.id,
        source: 'GUEST' as const,
        createdAt: new Date(Date.UTC(2026, 10, 1, 0, 0, index)),
        snapshot: { submittedAt: '2026-11-01T10:00:00.000Z', guests: [], answers: [] },
      })),
    });

    const response = await historyOf();

    expect(response.body).toHaveLength(100);
    expect(response.body[0]?.createdAt).toBe(
      new Date(Date.UTC(2026, 10, 1, 0, 0, 104)).toISOString(),
    );
    const text = JSON.stringify(response.body);
    for (const secret of ['family@example.test', 'tokenHash', 'test-token', token]) {
      expect(text).not.toContain(secret);
    }
  });

  it('участник автором-участником бывает только у версии из админки', async () => {
    const rsvp = await ctx.prisma.rSVP.create({
      data: { weddingId: ours, invitationId, status: 'SUBMITTED', submittedAt: new Date() },
    });

    await expect(
      ctx.prisma.rSVPHistory.create({
        data: {
          rsvpId: rsvp.id,
          source: 'GUEST',
          actorUserId: userIds.couple,
          snapshot: { submittedAt: '2026-11-01T10:00:00.000Z', guests: [], answers: [] },
        },
      }),
    ).rejects.toThrow();
  });

  it('чужая свадьба и чужое приглашение — 404, без входа — 401', async () => {
    expect((await historyOf('stranger')).status).toBe(404);
    expect((await historyOf('couple', ours, foreignInvitationId)).status).toBe(404);
    expect((await historyOf(null)).status).toBe(401);
  });

  it('ответ no-store', async () => {
    const response = await fetch(`${ctx.url}${path()}/history`, {
      headers: { cookie: cookies.couple },
    });

    expect(response.headers.get('cache-control')).toBe('no-store');
  });
});
