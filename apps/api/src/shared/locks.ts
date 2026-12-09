import type { Prisma } from '../generated/prisma/client.js';

// Одновременные изменения свадьбы ждут друг друга: иначе лимит можно перешагнуть,
// а состав приглашений разойтись с составом семей
export async function lockWedding(tx: Prisma.TransactionClient, weddingId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM "Wedding" WHERE "id" = ${weddingId}::uuid FOR NO KEY UPDATE`;
}

// Несколько приглашений сразу, всегда в одном порядке: две транзакции не ждут друг друга по кругу.
// Порядок блокировок везде один: свадьба → приглашение → состав приглашения.
export async function lockInvitations(
  tx: Prisma.TransactionClient,
  ids: readonly string[],
): Promise<void> {
  if (ids.length === 0) return;
  await tx.$queryRaw`SELECT 1 FROM "Invitation" WHERE "id" = ANY(${[...ids]}::uuid[]) ORDER BY "id" FOR UPDATE`;
}

// Операции над одним приглашением (отправка ответа, открытие, новая ссылка) идут по очереди
export async function lockInvitation(tx: Prisma.TransactionClient, id: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM "Invitation" WHERE "id" = ${id}::uuid FOR UPDATE`;
}
