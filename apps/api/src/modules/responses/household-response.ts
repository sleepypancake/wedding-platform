import type { HouseholdResponse } from '@wedding/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import { iso } from '../../shared/iso.js';

// Ответ семьи для админки: «Ответы» и ответ за гостей из админки (ADR-02 rsvp-site)

export const householdSelect = {
  id: true,
  householdId: true,
  status: true,
  membersChangedAt: true,
  household: { select: { name: true } },
  members: {
    select: {
      guest: {
        select: { id: true, firstName: true, lastName: true, isChild: true, plusOneAllowed: true },
      },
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

type HouseholdRow = Prisma.InvitationGetPayload<{ select: typeof householdSelect }>;

export function toHousehold(row: HouseholdRow): HouseholdResponse {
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
        plusOneAllowed: guest.plusOneAllowed,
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
