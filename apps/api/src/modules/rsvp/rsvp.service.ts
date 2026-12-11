import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DEFAULT_LANGUAGES,
  RSVP_HISTORY_LIMIT,
  type GuestAnswer,
  type GuestAttendance,
  type GuestInvitation,
  type GuestResponse,
  type HouseholdResponse,
  type RsvpCheckMode,
  type RsvpHistory,
  type SubmitRsvpRequest,
} from '@wedding/contracts';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { iso } from '../../shared/iso.js';
import { lockInvitation, lockWedding } from '../../shared/locks.js';
import { mapPrismaErrors } from '../../shared/prisma-errors.js';
import { householdSelect, toHousehold } from '../responses/household-response.js';
import { activeInvitationWhere } from './active-invitation.js';
import { readOptions } from './question-config.js';
import { checkSubmission, type CheckedRsvp } from './rsvp-validation.js';

// Негодный токен — всегда один и тот же ответ: нет, отозван, истёк, чужой формат (ADR-01)
const invalidLink = () => new NotFoundException();
const noInvitation = () => new NotFoundException('Приглашения нет');

// Кто сохраняет ответ (ADR-03 rsvp-site): гость по ссылке или участник свадьбы из админки
export type RsvpAuthor = { source: 'GUEST' } | { source: 'ADMIN'; userId: string };

const invitationSelect = {
  id: true,
  weddingId: true,
  status: true,
  openedAt: true,
  expiresAt: true,
  household: { select: { name: true } },
  wedding: {
    select: {
      name: true,
      settings: { select: { languages: true, rsvpDeadline: true } },
    },
  },
  members: {
    select: {
      guest: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          isChild: true,
          plusOneAllowed: true,
        },
      },
    },
    orderBy: [{ guest: { createdAt: 'asc' } }, { guest: { id: 'asc' } }],
  },
  rsvp: {
    select: {
      id: true,
      status: true,
      submittedAt: true,
      guestResponses: {
        select: { guestId: true, attendanceStatus: true, plusOne: true, plusOneName: true },
      },
      answers: { select: { questionId: true, guestId: true, value: true } },
    },
  },
} satisfies Prisma.InvitationSelect;

type Row = Prisma.InvitationGetPayload<{ select: typeof invitationSelect }>;

const questionSelect = {
  id: true,
  type: true,
  scope: true,
  label: true,
  isRequired: true,
  config: true,
} satisfies Prisma.RSVPQuestionSelect;

const byKey = <T extends { guestId: string | null; questionId?: string }>(item: T) =>
  `${item.questionId ?? ''}:${item.guestId ?? ''}`;

// Порядок гостей и ответов одинаковый: в ответе гостю, в истории и при сравнении версий
function sorted(response: GuestResponse): GuestResponse {
  return {
    submittedAt: response.submittedAt,
    guests: [...response.guests].sort((a, b) => a.guestId.localeCompare(b.guestId)),
    answers: [...response.answers].sort((a, b) => byKey(a).localeCompare(byKey(b))),
  };
}

// Сохранённый ответ в виде, который отдаётся гостю и пишется в историю
function currentResponse(row: Row): GuestInvitation['response'] {
  const { rsvp } = row;
  if (rsvp?.status !== 'SUBMITTED' || !rsvp.submittedAt) return null;

  const guests: GuestAttendance[] = rsvp.guestResponses.flatMap((item) =>
    item.attendanceStatus === 'UNDECIDED'
      ? []
      : [
          {
            guestId: item.guestId,
            attendance: item.attendanceStatus,
            plusOne: item.plusOne,
            plusOneName: item.plusOneName,
          },
        ],
  );
  const answers = rsvp.answers.map((item) => ({
    questionId: item.questionId,
    guestId: item.guestId,
    value: item.value as GuestAnswer['value'],
  }));

  return sorted({ submittedAt: rsvp.submittedAt.toISOString(), guests, answers });
}

const isClosed = (deadline: Date | null | undefined, now: Date) =>
  deadline !== null && deadline !== undefined && deadline <= now;

@Injectable()
export class RsvpService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  // Приглашение гостя. Первое открытие ставит «открыто» один раз.
  async view(token: string): Promise<GuestInvitation> {
    const found = await this.find(this.prisma, activeInvitationWhere(token));
    if (!found) throw invalidLink();
    const row = found.openedAt ? found : await this.markOpened(found.id);

    return this.present(this.prisma, row);
  }

  // Ответ отправляется целиком; новая версия уходит в историю в той же транзакции
  async submit(token: string, request: SubmitRsvpRequest): Promise<GuestInvitation> {
    const found = await this.find(this.prisma, activeInvitationWhere(token));
    if (!found) throw invalidLink();

    return this.guarded(() =>
      this.prisma.$transaction(async (tx) => {
        await lockInvitation(tx, found.id);
        // ссылку могли отозвать, пока запрос ждал блокировки
        const row = await this.find(tx, activeInvitationWhere(token));
        if (!row) throw invalidLink();

        if (isClosed(row.wedding.settings?.rsvpDeadline, new Date())) {
          throw new ConflictException('Срок ответа прошёл: ответ можно только посмотреть');
        }

        await this.checkAndSave(tx, row, request, 'guest', { source: 'GUEST' });

        const saved = await this.find(tx, activeInvitationWhere(token));
        if (!saved) throw invalidLink();
        return this.present(tx, saved);
      }),
    );
  }

  // Ответ за семью из админки (ADR-02 rsvp-site): срок ответа не проверяется, обязательные
  // вопросы не требуются. Порядок блокировок как у приглашений: свадьба → приглашение.
  async submitAsMember(
    weddingId: string,
    invitationId: string,
    userId: string,
    request: SubmitRsvpRequest,
  ): Promise<HouseholdResponse> {
    return this.guarded(() =>
      this.prisma.$transaction(async (tx) => {
        await lockWedding(tx, weddingId);
        await lockInvitation(tx, invitationId);
        const row = await this.find(tx, { id: invitationId, weddingId });
        if (!row) throw noInvitation();
        if (row.status === 'REVOKED') {
          throw new ConflictException('Приглашение отозвано: ответ за семью не вносится');
        }

        await this.checkAndSave(tx, row, request, 'admin', { source: 'ADMIN', userId });

        return toHousehold(
          await tx.invitation.findUniqueOrThrow({
            where: { id: invitationId },
            select: householdSelect,
          }),
        );
      }),
    );
  }

  // Версии ответа семьи от новых к старым (ADR-03 rsvp-site): без токенов и контактов
  async history(weddingId: string, invitationId: string): Promise<RsvpHistory> {
    const invitation = await this.prisma.invitation.findFirst({
      where: { id: invitationId, weddingId },
      select: {
        rsvp: {
          select: {
            history: {
              select: {
                id: true,
                createdAt: true,
                source: true,
                snapshot: true,
                actor: { select: { email: true } },
              },
              orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
              take: RSVP_HISTORY_LIMIT,
            },
          },
        },
      },
    });
    if (!invitation) throw noInvitation();

    return (invitation.rsvp?.history ?? []).map((version) => ({
      id: version.id,
      createdAt: version.createdAt.toISOString(),
      source: version.source,
      author: version.source === 'ADMIN' ? (version.actor?.email ?? null) : null,
      // снимки пишет только этот сервис, в виде ответа гостю
      snapshot: version.snapshot as unknown as GuestResponse,
    }));
  }

  // гостя могли убрать из приглашения между проверкой и записью
  private guarded<T>(run: () => Promise<T>): Promise<T> {
    return mapPrismaErrors(run, {
      P2003: () => new ConflictException('Состав приглашения изменился: обновите страницу'),
      P2002: () => new ConflictException('Ответ уже отправляется: повторите через секунду'),
    });
  }

  private async checkAndSave(
    tx: Prisma.TransactionClient,
    row: Row,
    request: SubmitRsvpRequest,
    mode: RsvpCheckMode,
    author: RsvpAuthor,
  ): Promise<void> {
    const questions = await this.activeQuestions(tx, row.weddingId);
    const checked = checkSubmission(
      request,
      row.members.map(({ guest }) => guest),
      questions.map((question) => ({ ...question, options: readOptions(question.config) })),
      mode,
    );
    if (!checked.ok) throw new BadRequestException(checked.problems);

    await this.save(tx, row, checked.value, author);
  }

  // Приглашение со всем, что нужно ответу: по токену гостя или по id из админки
  private find(
    client: Prisma.TransactionClient | PrismaService,
    where: Prisma.InvitationWhereInput,
  ): Promise<Row | null> {
    return client.invitation.findFirst({ where, select: invitationSelect });
  }

  private async markOpened(id: string): Promise<Row> {
    return this.prisma.$transaction(async (tx) => {
      await lockInvitation(tx, id);
      const row = await tx.invitation.findUniqueOrThrow({
        where: { id },
        select: invitationSelect,
      });
      // ссылку могли отозвать, пока запрос ждал блокировки
      if (row.status === 'REVOKED') throw invalidLink();
      if (row.expiresAt && row.expiresAt <= new Date()) throw invalidLink();
      if (row.openedAt) return row;

      return tx.invitation.update({
        where: { id },
        data: {
          openedAt: new Date(),
          status: row.status === 'DRAFT' || row.status === 'SENT' ? 'OPENED' : row.status,
        },
        select: invitationSelect,
      });
    });
  }

  private activeQuestions(client: Prisma.TransactionClient | PrismaService, weddingId: string) {
    return client.rSVPQuestion.findMany({
      where: { weddingId, isActive: true },
      select: questionSelect,
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    });
  }

  private async present(
    client: Prisma.TransactionClient | PrismaService,
    row: Row,
  ): Promise<GuestInvitation> {
    const questions = await this.activeQuestions(client, row.weddingId);
    const settings = row.wedding.settings;
    const deadline = settings?.rsvpDeadline ?? null;

    return {
      weddingName: row.wedding.name,
      householdName: row.household.name,
      guests: row.members.map(({ guest }) => guest),
      questions: questions.map(({ config, label, ...question }) => ({
        ...question,
        label: label as Record<string, string>,
        options: readOptions(config),
      })),
      languages: settings?.languages.length ? settings.languages : [...DEFAULT_LANGUAGES],
      rsvpDeadline: iso(deadline),
      closed: isClosed(deadline, new Date()),
      response: currentResponse(row),
    };
  }

  private async save(
    tx: Prisma.TransactionClient,
    row: Row,
    checked: CheckedRsvp,
    author: RsvpAuthor,
  ): Promise<void> {
    const before = currentResponse(row);
    const now = new Date();

    if (before && sameAnswers(before, checked)) {
      // повторная отправка того же ответа: ни истории, ни новой даты
      await this.markResponded(tx, row.id);
      return;
    }

    let rsvpId = row.rsvp?.id;
    if (rsvpId) {
      await tx.rSVPGuestResponse.deleteMany({ where: { rsvpId } });
      await tx.rSVPAnswer.deleteMany({ where: { rsvpId } });
      await tx.rSVP.update({
        where: { id: rsvpId },
        data: { status: 'SUBMITTED', submittedAt: now },
      });
    } else {
      const created = await tx.rSVP.create({
        data: {
          weddingId: row.weddingId,
          invitationId: row.id,
          status: 'SUBMITTED',
          submittedAt: now,
        },
        select: { id: true },
      });
      rsvpId = created.id;
    }

    const common = { weddingId: row.weddingId, invitationId: row.id, rsvpId };
    await tx.rSVPGuestResponse.createMany({
      data: checked.guests.map((guest) => ({
        ...common,
        guestId: guest.guestId,
        attendanceStatus: guest.attendance,
        plusOne: guest.plusOne,
        plusOneName: guest.plusOneName,
      })),
    });
    await tx.rSVPAnswer.createMany({
      data: checked.answers.map((answer) => ({
        ...common,
        questionId: answer.questionId,
        guestId: answer.guestId,
        value: answer.value as Prisma.InputJsonValue,
      })),
    });
    // каждая сохранённая версия, включая первую, — с автором (ADR-03 rsvp-site)
    await this.writeHistory(
      tx,
      rsvpId,
      sorted({ submittedAt: now.toISOString(), ...checked }),
      author,
      now,
    );
    await this.markResponded(tx, row.id);
  }

  // Состав подтверждён самим ответом: отметка «состав изменился» снимается
  private async markResponded(tx: Prisma.TransactionClient, id: string): Promise<void> {
    await tx.invitation.update({
      where: { id },
      data: { status: 'RESPONDED', membersChangedAt: null },
    });
  }

  private async writeHistory(
    tx: Prisma.TransactionClient,
    rsvpId: string,
    snapshot: GuestResponse,
    author: RsvpAuthor,
    createdAt: Date,
  ): Promise<void> {
    await tx.rSVPHistory.create({
      data: {
        rsvpId,
        snapshot: snapshot as unknown as Prisma.InputJsonValue,
        source: author.source,
        actorUserId: author.source === 'ADMIN' ? author.userId : null,
        createdAt,
      },
    });
  }
}

function sameAnswers(
  before: NonNullable<GuestInvitation['response']>,
  checked: CheckedRsvp,
): boolean {
  const normalize = (response: Pick<CheckedRsvp, 'guests' | 'answers'>) =>
    JSON.stringify({
      guests: response.guests
        .map((guest) => ({
          guestId: guest.guestId,
          attendance: guest.attendance,
          plusOne: guest.plusOne,
          plusOneName: guest.plusOneName,
        }))
        .sort((a, b) => a.guestId.localeCompare(b.guestId)),
      answers: response.answers
        .map((answer) => ({
          questionId: answer.questionId,
          guestId: answer.guestId,
          value: answer.value,
        }))
        .sort((a, b) => byKey(a).localeCompare(byKey(b))),
    });

  return normalize(before) === normalize(checked);
}
