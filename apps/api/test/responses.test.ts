import { randomUUID } from 'node:crypto';
import type { ResponsesOverview } from '@wedding/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { call, login, sessionCookie, startTestApp, testData } from './helpers/test-app.js';

type TestApp = Awaited<ReturnType<typeof startTestApp>>;
type Who = 'couple' | 'planner' | 'admin' | 'stranger';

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
  for (const [who, user] of Object.entries(users)) {
    cookies[who as Who] = sessionCookie(await login(ctx.url, user.email));
  }
});

beforeEach(async () => {
  await ctx.prisma.household.deleteMany({ where: { weddingId: { in: [ours, theirs] } } });
  await ctx.prisma.rSVPQuestion.deleteMany({ where: { weddingId: { in: [ours, theirs] } } });
});

afterAll(async () => {
  await data.cleanUp();
  await ctx.app.close();
});

const overview = (who: Who | null = 'couple', wedding = ours) =>
  call<ResponsesOverview>(ctx.url, `/weddings/${wedding}/responses`, {
    cookie: who ? cookies[who] : undefined,
  });

async function invited(
  weddingId: string,
  name: string,
  guests: string[],
  status: 'DRAFT' | 'REVOKED' = 'DRAFT',
) {
  const household = await ctx.prisma.household.create({
    data: {
      weddingId,
      name,
      guests: {
        create: guests.map((firstName, index) => ({
          firstName,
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
      tokenHash: randomUUID(),
      tokenEncrypted: 'test-token',
      status,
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
  return { household, invitation, guests: household.guests };
}

async function respond(
  weddingId: string,
  invitationId: string,
  responses: { guestId: string; attendanceStatus: 'ACCEPTED' | 'DECLINED'; plusOne?: boolean }[],
) {
  const rsvp = await ctx.prisma.rSVP.create({
    data: { weddingId, invitationId, status: 'SUBMITTED', submittedAt: new Date() },
  });
  await ctx.prisma.rSVPGuestResponse.createMany({
    data: responses.map((response) => ({ weddingId, rsvpId: rsvp.id, invitationId, ...response })),
  });
  await ctx.prisma.invitation.update({
    where: { id: invitationId },
    data: { status: 'RESPONDED' },
  });
  return rsvp;
}

describe('GET /weddings/:weddingId/responses', () => {
  it.each(['couple', 'planner', 'admin'] as const)('%s видит ответы', async (who) => {
    expect((await overview(who)).status).toBe(200);
  });

  it('без входа — 401, чужому — 404', async () => {
    expect((await overview(null)).status).toBe(401);
    expect((await overview('stranger')).status).toBe(404);
  });

  it('пустая свадьба — нули', async () => {
    const { body } = await overview();

    expect(body).toEqual({
      summary: {
        invitedGuests: 0,
        acceptedGuests: 0,
        declinedGuests: 0,
        noResponseGuests: 0,
        plusOnes: 0,
      },
      questions: [],
      households: [],
    });
  });

  it('сводка считает приглашённых, придут, не придут, не ответивших и «+1»', async () => {
    const ivanovs = await invited(ours, 'Ивановы', ['Иван', 'Маша', 'Пётр']);
    const solo = await invited(ours, 'Сидоров', ['Сидор']);
    await invited(ours, 'Молчуны', ['Анна', 'Борис']);
    await respond(ours, ivanovs.invitation.id, [
      { guestId: ivanovs.guests[0]!.id, attendanceStatus: 'ACCEPTED' },
      { guestId: ivanovs.guests[1]!.id, attendanceStatus: 'DECLINED' },
      { guestId: ivanovs.guests[2]!.id, attendanceStatus: 'ACCEPTED' },
    ]);
    await respond(ours, solo.invitation.id, [
      { guestId: solo.guests[0]!.id, attendanceStatus: 'ACCEPTED', plusOne: true },
    ]);

    const { body } = await overview();

    expect(body.summary).toEqual({
      invitedGuests: 6,
      acceptedGuests: 3,
      declinedGuests: 1,
      noResponseGuests: 2,
      plusOnes: 1,
    });
    expect(body.households.map(({ householdName }) => householdName)).toEqual([
      'Ивановы',
      'Молчуны',
      'Сидоров',
    ]);
    const quiet = body.households.find(({ householdName }) => householdName === 'Молчуны');
    expect(quiet).toMatchObject({ submittedAt: null, status: 'DRAFT' });
    expect(quiet?.guests.every(({ attendance }) => attendance === null)).toBe(true);
  });

  it('отозванные приглашения и чужая свадьба в счёт не идут', async () => {
    await invited(ours, 'Отозванные', ['Иван'], 'REVOKED');
    await invited(theirs, 'Чужие', ['Чужой']);

    const { body } = await overview();

    expect(body.summary.invitedGuests).toBe(0);
    expect(body.households).toEqual([]);
    expect(JSON.stringify(body)).not.toContain('Чужой');
  });

  it('ответы на вопросы и вопросы (в том числе выключенные) приходят вместе', async () => {
    const { invitation, guests } = await invited(ours, 'Ивановы', ['Иван']);
    const rsvp = await respond(ours, invitation.id, [
      { guestId: guests[0]!.id, attendanceStatus: 'ACCEPTED' },
    ]);
    const menu = await ctx.prisma.rSVPQuestion.create({
      data: {
        weddingId: ours,
        key: 'menu',
        type: 'SINGLE_CHOICE',
        scope: 'GUEST',
        label: { ru: 'Меню' },
        config: { options: [{ value: 'fish', label: { ru: 'Рыба' } }] },
      },
    });
    const off = await ctx.prisma.rSVPQuestion.create({
      data: {
        weddingId: ours,
        key: 'off',
        type: 'TEXT',
        scope: 'HOUSEHOLD',
        label: { ru: 'Старое' },
        isActive: false,
        sortOrder: 2,
      },
    });
    await ctx.prisma.rSVPAnswer.create({
      data: {
        weddingId: ours,
        invitationId: invitation.id,
        rsvpId: rsvp.id,
        questionId: menu.id,
        guestId: guests[0]!.id,
        value: 'fish',
      },
    });
    await ctx.prisma.rSVPAnswer.create({
      data: {
        weddingId: ours,
        invitationId: invitation.id,
        rsvpId: rsvp.id,
        questionId: off.id,
        value: 'старый ответ',
      },
    });

    const { body } = await overview();

    expect(body.questions.map(({ id, isActive }) => [id, isActive])).toEqual([
      [menu.id, true],
      [off.id, false],
    ]);
    expect(body.questions[0]?.options).toEqual([{ value: 'fish', label: { ru: 'Рыба' } }]);
    expect(body.households[0]?.answers).toEqual(
      expect.arrayContaining([
        { questionId: menu.id, guestId: guests[0]!.id, value: 'fish' },
        { questionId: off.id, guestId: null, value: 'старый ответ' },
      ]),
    );
  });

  it('показывает «состав изменился» и «+1» с именем', async () => {
    const { invitation, guests } = await invited(ours, 'Сидоров', ['Сидор']);
    await ctx.prisma.invitation.update({
      where: { id: invitation.id },
      data: { membersChangedAt: new Date() },
    });
    const rsvp = await respond(ours, invitation.id, [
      { guestId: guests[0]!.id, attendanceStatus: 'ACCEPTED', plusOne: true },
    ]);
    await ctx.prisma.rSVPGuestResponse.updateMany({
      where: { rsvpId: rsvp.id },
      data: { plusOneName: 'Анна' },
    });

    const household = (await overview()).body.households[0];

    expect(household?.membersChanged).toBe(true);
    expect(household?.guests[0]).toMatchObject({
      plusOne: true,
      plusOneName: 'Анна',
      attendance: 'ACCEPTED',
    });
  });
});
