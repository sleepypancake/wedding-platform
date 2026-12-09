import type { Prisma } from '../../generated/prisma/client.js';
import { hashToken } from '../../shared/secret-token.js';

// Действующее приглашение по токену: не отозвано и срок не вышел (ADR-01 приглашений).
// Единственное место этого правила: им пользуются ответы гостя, просмотр и загрузка фото.
export const activeInvitationWhere = (
  token: string,
  now: Date = new Date(),
): Prisma.InvitationWhereInput => ({
  tokenHash: hashToken(token),
  status: { not: 'REVOKED' },
  OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
});
