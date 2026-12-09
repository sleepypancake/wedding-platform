import { Inject, Injectable } from '@nestjs/common';
import type { GuestQuestion, HouseholdResponse, ResponsesOverview } from '@wedding/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { iso } from '../../shared/iso.js';
import { readOptions } from '../rsvp/question-config.js';

const invitationSelect = {
  id: true,
  householdId: true,
  status: true,
  membersChangedAt: true,
  household: { select: { name: true } },
  members: {
    select: {
      guest: { select: { id: true, firstName: true, lastName: true, isChild: true } },
    },
    orderBy: [{ guest: { createdAt: 'asc' } }, { guest: { id: 'asc' } }],
  },
  rsvp: {
    select: {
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

function toHousehold(row: Row): HouseholdResponse {
  const submitted = row.rsvp?.status === 'SUBMITTED' ? row.rsvp : null;
  const byGuest = new Map(
    submitted?.guestResponses.map((response) => [response.guestId, response]),
  );

  return {
    invitationId: row.id,
    householdId: row.householdId,
    householdName: row.household.name,
    status: row.status,
    submittedAt: iso(submitted?.submittedAt),
    membersChanged: row.membersChangedAt !== null,
    guests: row.members.map(({ guest }) => {
      const response = byGuest.get(guest.id);
      return {
        guestId: guest.id,
        firstName: guest.firstName,
        lastName: guest.lastName,
        isChild: guest.isChild,
        attendance:
          response && response.attendanceStatus !== 'UNDECIDED' ? response.attendanceStatus : null,
        plusOne: response?.plusOne ?? false,
        plusOneName: response?.plusOneName ?? null,
      };
    }),
    answers: (submitted?.answers ?? []).map(({ questionId, guestId, value }) => ({
      questionId,
      guestId,
      value: value as HouseholdResponse['answers'][number]['value'],
    })),
  };
}

@Injectable()
export class ResponsesService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  // Сводка и ответы по семьям. Считаются действующие приглашения: отозванные не в счёте.
  async overview(weddingId: string): Promise<ResponsesOverview> {
    const [rows, questions] = await Promise.all([
      this.prisma.invitation.findMany({
        where: { weddingId, status: { not: 'REVOKED' } },
        select: invitationSelect,
      }),
      this.prisma.rSVPQuestion.findMany({
        where: { weddingId },
        select: {
          id: true,
          type: true,
          scope: true,
          label: true,
          isRequired: true,
          isActive: true,
          config: true,
        },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      }),
    ]);

    const households = rows
      .map(toHousehold)
      .sort((a, b) => a.householdName.localeCompare(b.householdName, 'ru'));
    const guests = households.flatMap((household) => household.guests);
    const accepted = guests.filter(({ attendance }) => attendance === 'ACCEPTED');

    return {
      summary: {
        invitedGuests: guests.length,
        acceptedGuests: accepted.length,
        declinedGuests: guests.filter(({ attendance }) => attendance === 'DECLINED').length,
        noResponseGuests: guests.filter(({ attendance }) => attendance === null).length,
        plusOnes: accepted.filter(({ plusOne }) => plusOne).length,
      },
      questions: questions.map(
        ({ config, label, ...question }): GuestQuestion & { isActive: boolean } => ({
          ...question,
          label: label as Record<string, string>,
          options: readOptions(config),
        }),
      ),
      households,
    };
  }
}
