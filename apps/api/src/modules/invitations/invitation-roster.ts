import type { Prisma } from '../../generated/prisma/client.js';
import { lockInvitations } from '../../shared/locks.js';

// Состав приглашения — снимок гостей семьи; изменения в семье API переносит в приглашения
// сам и помечает их «состав изменился» (ADR-02). Вызывается внутри транзакции под
// блокировкой свадьбы (lockWedding).

interface GuestRef {
  weddingId: string;
  householdId: string;
  guestId: string;
}

// Гость добавлен в семью или перенесён в неё: входит в приглашения семьи
export async function addGuestToInvitations(
  tx: Prisma.TransactionClient,
  { weddingId, householdId, guestId }: GuestRef,
): Promise<void> {
  const invitations = await tx.invitation.findMany({
    where: { weddingId, householdId },
    select: { id: true },
  });
  if (invitations.length === 0) return;

  // приглашение блокируется раньше его состава, как и при отправке ответа гостем
  await lockInvitations(
    tx,
    invitations.map(({ id }) => id),
  );
  await tx.invitationMember.createMany({
    data: invitations.map(({ id }) => ({
      weddingId,
      householdId,
      invitationId: id,
      guestId,
    })),
    skipDuplicates: true,
  });
  await tx.invitation.updateMany({
    where: { id: { in: invitations.map(({ id }) => id) } },
    data: { membersChangedAt: new Date() },
  });
}

// Гость удалён или уходит в другую семью: выходит из приглашений, ответ за него исчезает
export async function removeGuestFromInvitations(
  tx: Prisma.TransactionClient,
  { weddingId, guestId }: Pick<GuestRef, 'weddingId' | 'guestId'>,
): Promise<void> {
  const members = await tx.invitationMember.findMany({
    where: { weddingId, guestId },
    select: { invitationId: true },
  });
  if (members.length === 0) return;

  await lockInvitations(
    tx,
    members.map(({ invitationId }) => invitationId),
  );
  await tx.invitationMember.deleteMany({ where: { weddingId, guestId } });
  await tx.invitation.updateMany({
    where: { id: { in: members.map(({ invitationId }) => invitationId) } },
    data: { membersChangedAt: new Date() },
  });
}

// «+1» в ответе возможен только у гостя, которому он разрешён
export async function clearStalePlusOnes(
  tx: Prisma.TransactionClient,
  weddingId: string,
): Promise<void> {
  await tx.rSVPGuestResponse.updateMany({
    where: { weddingId, plusOne: true, guest: { plusOneAllowed: false } },
    data: { plusOne: false, plusOneName: null },
  });
}
