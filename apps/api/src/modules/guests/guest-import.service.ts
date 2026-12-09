import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type {
  GuestImportApplyRequest,
  GuestImportPreviewRequest,
  GuestImportReport,
  GuestImportResult,
} from '@wedding/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { lockWedding } from '../../shared/locks.js';
import { addGuestsToInvitations, clearStalePlusOnes } from '../invitations/invitation-roster.js';
import { planImport, type ImportPlan, type PlannedGuest } from './guest-import-plan.js';

// Применение держит блокировку свадьбы, пока вставляет до 1000 гостей
const APPLY_TIMEOUT_MS = 30_000;

// Импорт гостей из строк (ADR-02, ADR-03). Файлов API не видит: строки приходят JSON-ом
// и проверяются здесь заново, что бы ни показал предпросмотр.
@Injectable()
export class GuestImportService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  // Ничего не пишет
  async preview(
    weddingId: string,
    { rows }: GuestImportPreviewRequest,
  ): Promise<GuestImportReport> {
    return (await this.plan(this.prisma, weddingId, rows)).report;
  }

  apply(
    weddingId: string,
    { rows, expected }: GuestImportApplyRequest,
  ): Promise<GuestImportResult> {
    return this.prisma.$transaction(
      async (tx) => {
        // одновременные применения и обычные правки списка идут по очереди
        await lockWedding(tx, weddingId);
        const plan = await this.plan(tx, weddingId, rows);
        const { report } = plan;

        // добавится не то, что показали: ничего не пишем, человек видит новый отчёт
        const matches =
          report.limitMessage === null &&
          report.newHouseholds === expected.households &&
          report.newGuests === expected.guests;
        if (!matches) return { applied: false, report };

        await this.write(tx, weddingId, plan);
        return { applied: true, report };
      },
      { timeout: APPLY_TIMEOUT_MS },
    );
  }

  private async plan(
    db: Prisma.TransactionClient,
    weddingId: string,
    rows: GuestImportPreviewRequest['rows'],
  ): Promise<ImportPlan> {
    const [settings, existing] = await Promise.all([
      db.weddingSettings.findUnique({ where: { weddingId }, select: { languages: true } }),
      db.household.findMany({
        where: { weddingId },
        select: {
          id: true,
          name: true,
          contactEmail: true,
          contactPhone: true,
          locale: true,
          notes: true,
          guests: {
            select: { firstName: true, lastName: true, plusOneAllowed: true },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          },
        },
        // при одинаковых названиях гости добавляются в самую раннюю семью
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
    ]);

    return planImport(rows, { languages: settings?.languages ?? ['ru'], existing });
  }

  private async write(
    tx: Prisma.TransactionClient,
    weddingId: string,
    { households, additions }: ImportPlan,
  ): Promise<void> {
    // createdAt задаётся явно по порядку строк: в одной транзакции у всех строк было бы одно время,
    // а порядок гостей в семье берётся из него
    const start = Date.now();
    let tick = 0;
    const guestRow = (householdId: string, guest: PlannedGuest) => ({
      id: randomUUID(),
      weddingId,
      householdId,
      createdAt: new Date(start + tick++),
      ...guest,
    });

    const newHouseholds = households.map((household) => ({ id: randomUUID(), household }));
    await tx.household.createMany({
      data: newHouseholds.map(({ id, household }) => ({
        id,
        weddingId,
        name: household.name,
        contactEmail: household.contactEmail,
        contactPhone: household.contactPhone,
        notes: household.notes,
        locale: household.locale,
      })),
    });

    const created = newHouseholds.flatMap(({ id, household }) =>
      household.guests.map((guest) => guestRow(id, guest)),
    );
    const added = additions.flatMap(({ householdId, guests }) =>
      guests.map((guest) => guestRow(householdId, guest)),
    );
    await tx.guest.createMany({ data: [...created, ...added] });

    // гость, добавленный в семью с приглашением, входит в приглашение, как при обычном добавлении
    await addGuestsToInvitations(
      tx,
      weddingId,
      added.map(({ householdId, id }) => ({ householdId, guestId: id })),
    );

    const crowded = additions.filter(({ clearsPlusOne }) => clearsPlusOne);
    if (crowded.length > 0) {
      await tx.guest.updateMany({
        where: {
          weddingId,
          householdId: { in: crowded.map(({ householdId }) => householdId) },
          plusOneAllowed: true,
        },
        data: { plusOneAllowed: false },
      });
    }
    // и в уже отправленных ответах «+1» не остаётся у того, кому он больше не разрешён
    await clearStalePlusOnes(tx, weddingId);
  }
}
