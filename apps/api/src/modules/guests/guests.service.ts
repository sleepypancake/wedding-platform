import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  GUESTS_PER_WEDDING_LIMIT,
  HOUSEHOLDS_PER_WEDDING_LIMIT,
  type CreateGuestRequest,
  type CreateHouseholdRequest,
  type Guest,
  type Household,
  type UpdateGuestRequest,
  type UpdateHouseholdRequest,
} from '@wedding/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { mapPrismaErrors } from '../../shared/prisma-errors.js';

// Поля перечислены явно: birthDate наружу не отдаётся (ADR-03 гостей)
const guestSelect = {
  id: true,
  householdId: true,
  firstName: true,
  lastName: true,
  isChild: true,
  plusOneAllowed: true,
  notes: true,
} satisfies Prisma.GuestSelect;

const householdSelect = {
  id: true,
  name: true,
  contactEmail: true,
  contactPhone: true,
  notes: true,
  guests: { select: guestSelect, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
} satisfies Prisma.HouseholdSelect;

const householdNotFound = () => new NotFoundException('Семьи нет в этой свадьбе');
const guestNotFound = () => new NotFoundException('Гостя нет в этой свадьбе');

// Каждый запрос ограничен weddingId: чужие семья и гость — то же, что несуществующие
@Injectable()
export class GuestsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  list(weddingId: string): Promise<Household[]> {
    return this.prisma.household.findMany({
      where: { weddingId },
      select: householdSelect,
      orderBy: [{ name: 'asc' }, { createdAt: 'asc' }],
    });
  }

  createHousehold(
    weddingId: string,
    { guests = [], ...household }: CreateHouseholdRequest,
  ): Promise<Household> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockWedding(tx, weddingId);
      if ((await tx.household.count({ where: { weddingId } })) >= HOUSEHOLDS_PER_WEDDING_LIMIT) {
        throw new ConflictException(`Не больше ${HOUSEHOLDS_PER_WEDDING_LIMIT} семей на свадьбу`);
      }
      await this.checkGuestLimit(tx, weddingId, guests.length);

      const people =
        guests.length > 1 ? guests.map((guest) => ({ ...guest, plusOneAllowed: false })) : guests;

      return tx.household.create({
        data: { ...household, weddingId, guests: { create: people } },
        select: householdSelect,
      });
    });
  }

  updateHousehold(weddingId: string, id: string, data: UpdateHouseholdRequest): Promise<Household> {
    return mapPrismaErrors(
      () =>
        this.prisma.household.update({
          where: { id, weddingId },
          data,
          select: householdSelect,
        }),
      { P2025: householdNotFound },
    );
  }

  // гости удаляются вместе с семьёй (каскад в базе)
  async deleteHousehold(weddingId: string, id: string): Promise<void> {
    await mapPrismaErrors(() => this.prisma.household.delete({ where: { id, weddingId } }), {
      P2025: householdNotFound,
    });
  }

  createGuest(weddingId: string, householdId: string, data: CreateGuestRequest): Promise<Guest> {
    const create = () =>
      this.prisma.$transaction(async (tx) => {
        await this.lockWedding(tx, weddingId);
        await this.checkHousehold(tx, weddingId, householdId);
        await this.checkGuestLimit(tx, weddingId, 1);

        const { id } = await tx.guest.create({
          data: { ...data, weddingId, householdId },
          select: { id: true },
        });
        await this.keepPlusOneForSoleGuest(tx, weddingId, householdId);

        return tx.guest.findUniqueOrThrow({ where: { id }, select: guestSelect });
      });

    // семью могли удалить после проверки: её удаление блокировки не берёт
    return mapPrismaErrors(create, { P2003: householdNotFound });
  }

  updateGuest(weddingId: string, id: string, data: UpdateGuestRequest): Promise<Guest> {
    const update = () =>
      this.prisma.$transaction(async (tx) => {
        // состав семьи не должен меняться, пока решается судьба «+1»
        await this.lockWedding(tx, weddingId);
        if (data.householdId) await this.checkHousehold(tx, weddingId, data.householdId);
        const { householdId } = await tx.guest.update({
          where: { id, weddingId },
          data,
          select: { householdId: true },
        });
        await this.keepPlusOneForSoleGuest(tx, weddingId, householdId);

        return tx.guest.findUniqueOrThrow({ where: { id }, select: guestSelect });
      });

    // семью могли удалить после проверки
    return mapPrismaErrors(update, { P2025: guestNotFound, P2003: householdNotFound });
  }

  async deleteGuest(weddingId: string, id: string): Promise<void> {
    await mapPrismaErrors(() => this.prisma.guest.delete({ where: { id, weddingId } }), {
      P2025: guestNotFound,
    });
  }

  private async checkHousehold(
    tx: Prisma.TransactionClient,
    weddingId: string,
    id: string,
  ): Promise<void> {
    const household = await tx.household.findFirst({
      where: { id, weddingId },
      select: { id: true },
    });
    if (!household) throw householdNotFound();
  }

  // «+1» остаётся только у гостя, который в семье один
  private async keepPlusOneForSoleGuest(
    tx: Prisma.TransactionClient,
    weddingId: string,
    householdId: string,
  ): Promise<void> {
    if ((await tx.guest.count({ where: { weddingId, householdId } })) < 2) return;
    await tx.guest.updateMany({
      where: { weddingId, householdId, plusOneAllowed: true },
      data: { plusOneAllowed: false },
    });
  }

  // одновременные добавления ждут друг друга, иначе лимит можно перешагнуть
  // (и изменения гостей: иначе «+1» мог бы остаться в семье из двух)
  private async lockWedding(tx: Prisma.TransactionClient, weddingId: string): Promise<void> {
    await tx.$queryRaw`SELECT 1 FROM "Wedding" WHERE "id" = ${weddingId}::uuid FOR NO KEY UPDATE`;
  }

  private async checkGuestLimit(
    tx: Prisma.TransactionClient,
    weddingId: string,
    added: number,
  ): Promise<void> {
    if ((await tx.guest.count({ where: { weddingId } })) + added > GUESTS_PER_WEDDING_LIMIT) {
      throw new ConflictException(`Не больше ${GUESTS_PER_WEDDING_LIMIT} гостей на свадьбу`);
    }
  }
}
