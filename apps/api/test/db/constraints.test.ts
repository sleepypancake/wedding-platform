import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/infrastructure/database/prisma.service.js';
import { testDatabaseUrl } from './test-database-url.js';

const FOREIGN_KEY_VIOLATION = { code: 'P2003' };
const UNIQUE_VIOLATION = { code: 'P2002' };

const prisma = new PrismaService({
  PORT: 3000,
  DATABASE_URL: testDatabaseUrl(),
  COOKIE_SECURE: true,
});
const createdWeddingIds: string[] = [];

async function createWedding() {
  const wedding = await prisma.wedding.create({
    data: { name: 'Test wedding', slug: `test-${randomUUID()}` },
  });
  createdWeddingIds.push(wedding.id);
  const weddingId = wedding.id;

  const household = await prisma.household.create({ data: { weddingId, name: 'Test family' } });
  const guest = await prisma.guest.create({
    data: { weddingId, householdId: household.id, firstName: 'test-guest' },
  });
  const invitation = await prisma.invitation.create({
    data: {
      weddingId,
      householdId: household.id,
      tokenHash: randomUUID(),
      tokenEncrypted: 'test-token',
    },
  });

  return { weddingId, household, guest, invitation };
}

type TestWedding = Awaited<ReturnType<typeof createWedding>>;

describe('Ограничения базы данных', () => {
  let ours: TestWedding;
  let theirs: TestWedding;

  beforeEach(async () => {
    ours = await createWedding();
    theirs = await createWedding();
  });

  afterAll(async () => {
    await prisma.wedding.deleteMany({ where: { id: { in: createdWeddingIds } } });
    await prisma.$disconnect();
  });

  describe('изоляция свадеб', () => {
    it('своего гостя можно добавить в приглашение', async () => {
      const member = await prisma.invitationMember.create({
        data: {
          weddingId: ours.weddingId,
          invitationId: ours.invitation.id,
          guestId: ours.guest.id,
        },
      });

      expect(member.guestId).toBe(ours.guest.id);
    });

    it.each(['своей', 'чужой'] as const)(
      'гостя чужой свадьбы нельзя добавить в приглашение (weddingId %s свадьбы)',
      async (owner) => {
        const create = prisma.invitationMember.create({
          data: {
            weddingId: owner === 'своей' ? ours.weddingId : theirs.weddingId,
            invitationId: ours.invitation.id,
            guestId: theirs.guest.id,
          },
        });

        await expect(create).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);
      },
    );

    it('гостя нельзя поселить в семью чужой свадьбы', async () => {
      const create = prisma.guest.create({
        data: {
          weddingId: ours.weddingId,
          householdId: theirs.household.id,
          firstName: 'test-guest',
        },
      });

      await expect(create).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);
    });
  });

  describe('ответы RSVP', () => {
    async function createRsvpAndQuestion() {
      const { weddingId, invitation } = ours;
      const rsvp = await prisma.rSVP.create({
        data: { weddingId, invitationId: invitation.id },
      });
      const question = await prisma.rSVPQuestion.create({
        data: { weddingId, key: 'menu', type: 'TEXT', scope: 'GUEST', label: { en: 'Menu' } },
      });

      return { weddingId, rsvpId: rsvp.id, questionId: question.id };
    }

    it('второй ответ гостя на тот же вопрос отклоняется', async () => {
      const data = { ...(await createRsvpAndQuestion()), guestId: ours.guest.id, value: 'fish' };
      await prisma.rSVPAnswer.create({ data });

      await expect(prisma.rSVPAnswer.create({ data })).rejects.toMatchObject(UNIQUE_VIOLATION);
    });

    it('второй ответ семьи на тот же вопрос отклоняется', async () => {
      const data = { ...(await createRsvpAndQuestion()), value: 'fish' };
      await prisma.rSVPAnswer.create({ data });

      await expect(prisma.rSVPAnswer.create({ data })).rejects.toMatchObject(UNIQUE_VIOLATION);
    });

    it('ответ семьи и ответ гостя на один вопрос не конфликтуют', async () => {
      const data = { ...(await createRsvpAndQuestion()), value: 'fish' };
      await prisma.rSVPAnswer.create({ data });
      await prisma.rSVPAnswer.create({ data: { ...data, guestId: ours.guest.id } });

      expect(await prisma.rSVPAnswer.count({ where: { rsvpId: data.rsvpId } })).toBe(2);
    });

    it('нельзя ответить за гостя чужой свадьбы', async () => {
      const data = { ...(await createRsvpAndQuestion()), guestId: theirs.guest.id, value: 'fish' };

      await expect(prisma.rSVPAnswer.create({ data })).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);
    });
  });

  describe('сайт свадьбы', () => {
    async function createWebsite() {
      return prisma.weddingWebsite.create({
        data: { weddingId: ours.weddingId, frontendKey: 'demo' },
      });
    }

    const hostname = () => `${randomUUID()}.example.test`;

    it('второй основной домен отклоняется', async () => {
      const { id: websiteId } = await createWebsite();
      await prisma.domain.create({ data: { websiteId, hostname: hostname(), isPrimary: true } });

      const second = prisma.domain.create({
        data: { websiteId, hostname: hostname(), isPrimary: true },
      });

      await expect(second).rejects.toMatchObject(UNIQUE_VIOLATION);
    });

    it('неосновных доменов может быть несколько', async () => {
      const { id: websiteId } = await createWebsite();
      await prisma.domain.create({ data: { websiteId, hostname: hostname() } });
      await prisma.domain.create({ data: { websiteId, hostname: hostname() } });

      expect(await prisma.domain.count({ where: { websiteId } })).toBe(2);
    });

    it('второй язык по умолчанию отклоняется', async () => {
      const { id: websiteId } = await createWebsite();
      await prisma.websiteLocale.create({ data: { websiteId, locale: 'ru', isDefault: true } });

      const second = prisma.websiteLocale.create({
        data: { websiteId, locale: 'en', isDefault: true },
      });

      await expect(second).rejects.toMatchObject(UNIQUE_VIOLATION);
    });
  });

  it('альбом галереи по умолчанию закрыт', async () => {
    const gallery = await prisma.gallery.create({
      data: { weddingId: ours.weddingId, name: 'Test gallery' },
    });

    const album = await prisma.galleryAlbum.create({
      data: { weddingId: ours.weddingId, galleryId: gallery.id, name: 'Test album' },
    });

    expect(album.visibility).toBe('PRIVATE');
  });
});
