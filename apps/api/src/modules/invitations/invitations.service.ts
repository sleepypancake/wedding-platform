import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DEFAULT_LANGUAGES,
  invitationStatusFor,
  type CreateInvitationsRequest,
  type Invitation,
  type InvitationLink,
  type InvitationLinksItem,
  type UpdateInvitationRequest,
} from '@wedding/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { iso } from '../../shared/iso.js';
import { lockInvitation, lockWedding } from '../../shared/locks.js';
import { mapPrismaErrors } from '../../shared/prisma-errors.js';
import { createToken, hashToken } from '../../shared/secret-token.js';
import { siteAddressSelect, siteUrlFrom } from '../site-domains/site-address.js';
import { buildInvitationUrl, type LinkSettings } from './invitation-link.js';
import { TokenCipher, TokenDecryptError } from './token-cipher.js';

const select = {
  id: true,
  householdId: true,
  status: true,
  sentAt: true,
  openedAt: true,
  expiresAt: true,
  createdAt: true,
  membersChangedAt: true,
  members: { select: { guestId: true } },
  rsvp: { select: { status: true, submittedAt: true } },
} satisfies Prisma.InvitationSelect;

type Row = Prisma.InvitationGetPayload<{ select: typeof select }>;

const isResponded = (row: Pick<Row, 'rsvp'>) => row.rsvp?.status === 'SUBMITTED';

const toInvitation = (row: Row): Invitation => ({
  id: row.id,
  householdId: row.householdId,
  status: row.status,
  sentAt: iso(row.sentAt),
  openedAt: iso(row.openedAt),
  respondedAt: isResponded(row) ? iso(row.rsvp?.submittedAt) : null,
  expiresAt: iso(row.expiresAt),
  createdAt: row.createdAt.toISOString(),
  guestIds: row.members.map(({ guestId }) => guestId),
  membersChanged: row.membersChangedAt !== null,
});

const notFound = () => new NotFoundException('Приглашения нет в этой свадьбе');
const householdNotFound = () => new NotFoundException('Семьи нет в этой свадьбе');
const revoked = () => new ConflictException('Приглашение отозвано: сначала восстановите его');
const activeExists = () => new ConflictException('У семьи уже есть действующее приглашение');
const noSiteUrl = () =>
  new ConflictException('Не задан адрес сайта свадьбы: ссылку собрать нельзя');
const cannotShow = () => new ConflictException('Ссылку показать нельзя: нажмите «Новая ссылка»');

const statusAfterReset = (row: Row, patch: { sentAt: Date | null; openedAt: Date | null }) =>
  invitationStatusFor({ responded: isResponded(row), ...patch });

@Injectable()
export class InvitationsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TokenCipher) private readonly cipher: TokenCipher,
  ) {}

  async list(weddingId: string): Promise<Invitation[]> {
    const rows = await this.prisma.invitation.findMany({
      where: { weddingId },
      select,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toInvitation);
  }

  // Для одной семьи или для всех семей с гостями, у которых нет действующего приглашения
  create(weddingId: string, { householdId }: CreateInvitationsRequest): Promise<Invitation[]> {
    const create = () =>
      this.prisma.$transaction(async (tx) => {
        await lockWedding(tx, weddingId);

        if (householdId) {
          const household = await tx.household.findFirst({
            where: { id: householdId, weddingId },
            select: { id: true, _count: { select: { guests: true } } },
          });
          if (!household) throw householdNotFound();
          if (household._count.guests === 0) {
            throw new ConflictException('В семье нет гостей: приглашать некого');
          }
          const existing = await tx.invitation.count({
            where: { weddingId, householdId, status: { not: 'REVOKED' } },
          });
          if (existing > 0) throw activeExists();
        }

        const households = await tx.household.findMany({
          where: {
            weddingId,
            ...(householdId
              ? { id: householdId }
              : {
                  guests: { some: {} },
                  invitations: { none: { status: { not: 'REVOKED' } } },
                }),
          },
          select: { id: true, guests: { select: { id: true } } },
        });

        const invitations = households.map((household) => ({
          household,
          id: randomUUID(),
          token: createToken(),
        }));
        await tx.invitation.createMany({
          data: invitations.map(({ household, id, token }) => ({
            id,
            weddingId,
            householdId: household.id,
            tokenHash: hashToken(token),
            tokenEncrypted: this.cipher.encrypt(token),
          })),
        });
        await tx.invitationMember.createMany({
          data: invitations.flatMap(({ household, id }) =>
            household.guests.map((guest) => ({
              weddingId,
              invitationId: id,
              householdId: household.id,
              guestId: guest.id,
            })),
          ),
        });

        const rows = await tx.invitation.findMany({
          where: { id: { in: invitations.map(({ id }) => id) } },
          select,
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        });
        return rows.map(toInvitation);
      });

    // перед записью проверено, что действующего приглашения нет, но база — последний рубеж
    return mapPrismaErrors(create, { P2002: activeExists, P2003: householdNotFound });
  }

  async link(weddingId: string, id: string): Promise<InvitationLink> {
    const row = await this.prisma.invitation.findFirst({
      where: { id, weddingId },
      select: {
        status: true,
        tokenEncrypted: true,
        household: { select: { locale: true } },
      },
    });
    if (!row) throw notFound();
    if (row.status === 'REVOKED') throw revoked();

    const settings = await this.linkSettings(weddingId);
    return { url: this.urlFor(settings, row.household.locale, row.tokenEncrypted) };
  }

  // Все действующие ссылки: для «Скопировать все ссылки»
  async links(weddingId: string): Promise<InvitationLinksItem[]> {
    const settings = await this.linkSettings(weddingId);
    const rows = await this.prisma.invitation.findMany({
      where: { weddingId, status: { not: 'REVOKED' } },
      select: {
        id: true,
        householdId: true,
        tokenEncrypted: true,
        household: { select: { locale: true } },
      },
      orderBy: [{ household: { name: 'asc' } }, { createdAt: 'asc' }],
    });

    return rows.map((row) => ({
      invitationId: row.id,
      householdId: row.householdId,
      url: this.urlFor(settings, row.household.locale, row.tokenEncrypted),
    }));
  }

  // Новая ссылка: старая перестаёт работать, ответ остаётся (ADR-02). «Отправлено» и
  // «открыто» относились к старой ссылке и сбрасываются.
  rotate(weddingId: string, id: string): Promise<Invitation> {
    return this.change(weddingId, id, async (tx, row) => {
      if (row.status === 'REVOKED') throw revoked();
      const token = createToken();
      const patch = { sentAt: null, openedAt: null };

      return tx.invitation.update({
        where: { id },
        data: {
          ...patch,
          tokenHash: hashToken(token),
          tokenEncrypted: this.cipher.encrypt(token),
          status: statusAfterReset(row, patch),
        },
        select,
      });
    });
  }

  revoke(weddingId: string, id: string): Promise<Invitation> {
    return this.change(weddingId, id, (tx, row) =>
      row.status === 'REVOKED'
        ? Promise.resolve(row)
        : tx.invitation.update({ where: { id }, data: { status: 'REVOKED' }, select }),
    );
  }

  // Прежний статус: «ответил», иначе «открыл», «отправлено» или черновик
  restore(weddingId: string, id: string): Promise<Invitation> {
    return mapPrismaErrors(
      () =>
        this.change(weddingId, id, (tx, row) =>
          row.status !== 'REVOKED'
            ? Promise.resolve(row)
            : tx.invitation.update({
                where: { id },
                data: {
                  status: invitationStatusFor({
                    responded: isResponded(row),
                    openedAt: row.openedAt,
                    sentAt: row.sentAt,
                  }),
                },
                select,
              }),
        ),
      { P2002: activeExists },
    );
  }

  markSent(weddingId: string, id: string): Promise<Invitation> {
    return this.change(weddingId, id, (tx, row) => {
      if (row.status === 'REVOKED') throw revoked();
      const sentAt = row.sentAt ?? new Date();

      return tx.invitation.update({
        where: { id },
        data: {
          sentAt,
          status: invitationStatusFor({
            responded: isResponded(row),
            openedAt: row.openedAt,
            sentAt,
          }),
        },
        select,
      });
    });
  }

  // Состав (кто приглашён) и срок действия ссылки. Сохранённый состав пара подтверждает:
  // отметка «состав изменился» снимается.
  update(
    weddingId: string,
    id: string,
    { guestIds, expiresAt }: UpdateInvitationRequest,
  ): Promise<Invitation> {
    // под блокировкой свадьбы: состав семьи читается тогда, когда его уже никто не меняет
    return this.change(
      weddingId,
      id,
      async (tx, row) => {
        if (row.status === 'REVOKED') throw revoked();

        if (guestIds) {
          const wanted = [...new Set(guestIds)];
          const guests = await tx.guest.findMany({
            where: { weddingId, householdId: row.householdId, id: { in: wanted } },
            select: { id: true },
          });
          if (guests.length !== wanted.length) {
            throw new BadRequestException('Приглашать можно только гостей этой семьи');
          }
          await tx.invitationMember.deleteMany({
            where: { invitationId: id, guestId: { notIn: wanted } },
          });
          await tx.invitationMember.createMany({
            data: wanted.map((guestId) => ({
              weddingId,
              invitationId: id,
              householdId: row.householdId,
              guestId,
            })),
            skipDuplicates: true,
          });
        }

        return tx.invitation.update({
          where: { id },
          data: {
            membersChangedAt: null,
            expiresAt: expiresAt === undefined ? undefined : expiresAt ? new Date(expiresAt) : null,
          },
          select,
        });
      },
      { lockWeddingFirst: true },
    );
  }

  // Операция над приглашением под его блокировкой: состояние читается уже внутри неё
  private change(
    weddingId: string,
    id: string,
    run: (tx: Prisma.TransactionClient, row: Row) => Promise<Row>,
    { lockWeddingFirst = false }: { lockWeddingFirst?: boolean } = {},
  ): Promise<Invitation> {
    return this.prisma.$transaction(async (tx) => {
      if (lockWeddingFirst) await lockWedding(tx, weddingId);
      await lockInvitation(tx, id);
      const row = await tx.invitation.findFirst({ where: { id, weddingId }, select });
      if (!row) throw notFound();

      return toInvitation(await run(tx, row));
    });
  }

  // Ссылки строятся от основного адреса сайта (ADR-01 плана site-domains)
  private async linkSettings(weddingId: string): Promise<LinkSettings> {
    const wedding = await this.prisma.wedding.findUnique({
      where: { id: weddingId },
      select: {
        ...siteAddressSelect,
        settings: { select: { siteUrl: true, languages: true } },
      },
    });
    const siteUrl = siteUrlFrom(wedding);
    if (!siteUrl) throw noSiteUrl();
    const languages = wedding?.settings?.languages ?? [];

    return { siteUrl, languages: languages.length ? languages : DEFAULT_LANGUAGES };
  }

  private urlFor(settings: LinkSettings, locale: string | null, encrypted: string): string {
    try {
      return buildInvitationUrl(settings, locale, this.cipher.decrypt(encrypted));
    } catch (error) {
      if (error instanceof TokenDecryptError) throw cannotShow();
      throw error;
    }
  }
}
