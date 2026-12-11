import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/infrastructure/database/prisma.service.js';
import { testDatabaseUrl } from './test-database-url.js';

const FOREIGN_KEY_VIOLATION = { code: 'P2003' };
const UNIQUE_VIOLATION = { code: 'P2002' };

const prisma = new PrismaService({ DATABASE_URL: testDatabaseUrl() });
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
          householdId: ours.household.id,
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
            householdId: ours.household.id,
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

  describe('состав приглашения', () => {
    const join = (
      invitation: TestWedding['invitation'],
      guest: { id: string; householdId: string },
    ) =>
      prisma.invitationMember.create({
        data: {
          weddingId: invitation.weddingId,
          invitationId: invitation.id,
          householdId: guest.householdId,
          guestId: guest.id,
        },
      });

    async function otherFamily() {
      const household = await prisma.household.create({
        data: { weddingId: ours.weddingId, name: 'Other family' },
      });
      const guest = await prisma.guest.create({
        data: { weddingId: ours.weddingId, householdId: household.id, firstName: 'test-other' },
      });

      return { household, guest };
    }

    it('гость чужой семьи той же свадьбы не входит в приглашение', async () => {
      const { household, guest } = await otherFamily();

      // семья указана как семья приглашения: не совпадает с семьёй гостя
      await expect(
        prisma.invitationMember.create({
          data: {
            weddingId: ours.weddingId,
            invitationId: ours.invitation.id,
            householdId: ours.household.id,
            guestId: guest.id,
          },
        }),
      ).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);
      // семья указана как семья гостя: не совпадает с семьёй приглашения
      await expect(
        prisma.invitationMember.create({
          data: {
            weddingId: ours.weddingId,
            invitationId: ours.invitation.id,
            householdId: household.id,
            guestId: guest.id,
          },
        }),
      ).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);
      expect(await prisma.invitationMember.count({ where: { guestId: guest.id } })).toBe(0);
    });

    it('гостя нельзя перенести в другую семью, пока он в составе приглашения', async () => {
      const { household } = await otherFamily();
      await join(ours.invitation, ours.guest);

      await expect(
        prisma.guest.update({ where: { id: ours.guest.id }, data: { householdId: household.id } }),
      ).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);

      await prisma.invitationMember.deleteMany({ where: { guestId: ours.guest.id } });
      const moved = await prisma.guest.update({
        where: { id: ours.guest.id },
        data: { householdId: household.id },
      });
      expect(moved.householdId).toBe(household.id);
    });

    it('гость удаляется вместе со своим местом в составе приглашения', async () => {
      await join(ours.invitation, ours.guest);

      await prisma.guest.delete({ where: { id: ours.guest.id } });

      expect(
        await prisma.invitationMember.count({ where: { invitationId: ours.invitation.id } }),
      ).toBe(0);
    });

    it('семья удаляется вместе с приглашениями и составом', async () => {
      await join(ours.invitation, ours.guest);

      await prisma.household.delete({ where: { id: ours.household.id } });

      expect(await prisma.invitation.count({ where: { id: ours.invitation.id } })).toBe(0);
      expect(await prisma.invitationMember.count({ where: { guestId: ours.guest.id } })).toBe(0);
    });
  });

  describe('приглашения семьи', () => {
    const another = (status?: 'REVOKED') =>
      prisma.invitation.create({
        data: {
          weddingId: ours.weddingId,
          householdId: ours.household.id,
          tokenHash: randomUUID(),
          tokenEncrypted: 'test-token',
          status,
        },
      });

    it('второе неотозванное приглашение семьи отклоняется', async () => {
      await expect(another()).rejects.toMatchObject(UNIQUE_VIOLATION);
    });

    it('отозванных приглашений у семьи может быть несколько', async () => {
      await prisma.invitation.update({
        where: { id: ours.invitation.id },
        data: { status: 'REVOKED' },
      });
      await another('REVOKED');
      await another();

      expect(await prisma.invitation.count({ where: { householdId: ours.household.id } })).toBe(3);
    });

    it('отозванное приглашение нельзя восстановить, пока есть действующее', async () => {
      await prisma.invitation.update({
        where: { id: ours.invitation.id },
        data: { status: 'REVOKED' },
      });
      await another();

      const restore = prisma.invitation.update({
        where: { id: ours.invitation.id },
        data: { status: 'DRAFT' },
      });

      await expect(restore).rejects.toMatchObject(UNIQUE_VIOLATION);
    });
  });

  describe('ответы RSVP', () => {
    async function createRsvpAndQuestion(wedding: TestWedding = ours) {
      const { weddingId, invitation, household, guest } = wedding;
      await prisma.invitationMember.create({
        data: {
          weddingId,
          invitationId: invitation.id,
          householdId: household.id,
          guestId: guest.id,
        },
      });
      const rsvp = await prisma.rSVP.create({
        data: { weddingId, invitationId: invitation.id },
      });
      const question = await prisma.rSVPQuestion.create({
        data: { weddingId, key: 'menu', type: 'TEXT', scope: 'GUEST', label: { en: 'Menu' } },
      });

      return {
        weddingId,
        invitationId: invitation.id,
        rsvpId: rsvp.id,
        questionId: question.id,
      };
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

    it('нельзя ответить за гостя, которого нет в составе приглашения', async () => {
      const own = await createRsvpAndQuestion();
      const household = await prisma.household.create({
        data: { weddingId: ours.weddingId, name: 'Other family' },
      });
      const outsider = await prisma.guest.create({
        data: { weddingId: ours.weddingId, householdId: household.id, firstName: 'test-other' },
      });

      await expect(
        prisma.rSVPAnswer.create({ data: { ...own, guestId: outsider.id, value: 'fish' } }),
      ).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);
      await expect(
        prisma.rSVPGuestResponse.create({
          data: {
            weddingId: own.weddingId,
            rsvpId: own.rsvpId,
            invitationId: own.invitationId,
            guestId: outsider.id,
            attendanceStatus: 'ACCEPTED',
          },
        }),
      ).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);
    });

    it('ответ за гостя состава принимается и хранит «+1»', async () => {
      const own = await createRsvpAndQuestion();

      const response = await prisma.rSVPGuestResponse.create({
        data: {
          weddingId: own.weddingId,
          rsvpId: own.rsvpId,
          invitationId: own.invitationId,
          guestId: ours.guest.id,
          attendanceStatus: 'ACCEPTED',
          plusOne: true,
          plusOneName: 'test-plus-one',
        },
      });

      expect(response).toMatchObject({ plusOne: true, plusOneName: 'test-plus-one' });
    });

    it('ответ нельзя привязать к RSVP другого приглашения или свадьбы', async () => {
      const own = await createRsvpAndQuestion();
      const foreign = await createRsvpAndQuestion(theirs);

      await expect(
        prisma.rSVPAnswer.create({ data: { ...own, rsvpId: foreign.rsvpId, value: 'fish' } }),
      ).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);
      await expect(
        prisma.rSVPAnswer.create({ data: { ...own, weddingId: theirs.weddingId, value: 'fish' } }),
      ).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);
    });

    it('ответы удаляются вместе с гостем из состава приглашения', async () => {
      const own = await createRsvpAndQuestion();
      await prisma.rSVPAnswer.create({ data: { ...own, guestId: ours.guest.id, value: 'fish' } });

      await prisma.invitationMember.deleteMany({ where: { guestId: ours.guest.id } });

      expect(await prisma.rSVPAnswer.count({ where: { rsvpId: own.rsvpId } })).toBe(0);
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

    it('у адреса есть вид: поддомен или свой домен', async () => {
      const { id: websiteId } = await createWebsite();
      const domain = await prisma.domain.create({ data: { websiteId, hostname: hostname() } });
      const subdomain = await prisma.domain.create({
        data: { websiteId, hostname: hostname(), kind: 'SUBDOMAIN' },
      });

      expect(domain.kind).toBe('CUSTOM');
      expect(subdomain.kind).toBe('SUBDOMAIN');
    });
  });

  describe('галерея', () => {
    async function createAlbum(weddingId: string, data: Record<string, unknown> = {}) {
      const gallery = await prisma.gallery.create({ data: { weddingId, name: 'Test gallery' } });
      return prisma.galleryAlbum.create({
        data: { weddingId, galleryId: gallery.id, name: 'Test album', ...data },
      });
    }

    async function createPhoto(
      weddingId: string,
      albumId: string,
      data: Record<string, unknown> = {},
    ) {
      const asset = await prisma.mediaAsset.create({
        data: {
          weddingId,
          storageKey: `weddings/${weddingId}/${randomUUID()}`,
          mimeType: 'image/jpeg',
          sizeBytes: 1,
          width: 10,
          height: 10,
        },
      });
      return prisma.galleryPhoto.create({
        data: { weddingId, albumId, mediaAssetId: asset.id, ...data },
      });
    }

    it('пароль можно задать только открытому альбому', async () => {
      const album = await createAlbum(ours.weddingId, {
        visibility: 'PUBLIC',
        passwordHash: 'test-hash',
      });

      expect(album.passwordHash).toBe('test-hash');
      for (const visibility of ['PRIVATE', 'INVITATION_ONLY'] as const) {
        await expect(
          createAlbum(ours.weddingId, { visibility, passwordHash: 'test-hash' }),
        ).rejects.toThrow();
        await expect(
          prisma.galleryAlbum.update({ where: { id: album.id }, data: { visibility } }),
        ).rejects.toThrow();
      }
    });

    it('фото привязывается к приглашению только своей свадьбы', async () => {
      const album = await createAlbum(ours.weddingId);

      const own = await createPhoto(ours.weddingId, album.id, {
        uploadedByInvitationId: ours.invitation.id,
      });
      const foreign = createPhoto(ours.weddingId, album.id, {
        uploadedByInvitationId: theirs.invitation.id,
      });

      expect(own.uploadedByInvitationId).toBe(ours.invitation.id);
      await expect(foreign).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);
    });

    it('при удалении приглашения фото остаётся, пустеет только ссылка на приглашение', async () => {
      const album = await createAlbum(ours.weddingId);
      const photo = await createPhoto(ours.weddingId, album.id, {
        uploadedByInvitationId: ours.invitation.id,
      });

      await prisma.invitation.delete({ where: { id: ours.invitation.id } });

      const after = await prisma.galleryPhoto.findUniqueOrThrow({ where: { id: photo.id } });
      expect(after.uploadedByInvitationId).toBeNull();
      expect(after.weddingId).toBe(ours.weddingId);
    });

    it('при удалении семьи фото гостей остаются без приглашения', async () => {
      const album = await createAlbum(ours.weddingId);
      const photo = await createPhoto(ours.weddingId, album.id, {
        uploadedByInvitationId: ours.invitation.id,
      });

      await prisma.household.delete({ where: { id: ours.household.id } });

      const after = await prisma.galleryPhoto.findUniqueOrThrow({ where: { id: photo.id } });
      expect(after.uploadedByInvitationId).toBeNull();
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
