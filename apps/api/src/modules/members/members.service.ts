import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AccountLink,
  AddMemberRequest,
  AddMemberResponse,
  UpdateMemberRequest,
  WeddingMember,
} from '@wedding/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { mapPrismaErrors } from '../../shared/prisma-errors.js';
import { AccountLinkService } from '../auth/account-link.service.js';

const select = {
  id: true,
  role: true,
  user: { select: { email: true, passwordHash: true } },
} satisfies Prisma.WeddingMemberSelect;

type Row = Prisma.WeddingMemberGetPayload<{ select: typeof select }>;

const toMember = ({ id, role, user }: Row): WeddingMember => ({
  id,
  role,
  email: user.email,
  hasPassword: user.passwordHash !== null,
});

const notFound = () => new NotFoundException('Участника нет в этой свадьбе');

// Все запросы ограничены weddingId: чужой участник — то же, что несуществующий
@Injectable()
export class MembersService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AccountLinkService) private readonly links: AccountLinkService,
  ) {}

  async list(weddingId: string): Promise<WeddingMember[]> {
    const members = await this.prisma.weddingMember.findMany({
      where: { weddingId },
      select,
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
    });
    return members.map(toMember);
  }

  // Заводит учётную запись, если её нет, и выдаёт ссылку тому, у кого нет пароля
  async add(weddingId: string, { email, role }: AddMemberRequest): Promise<AddMemberResponse> {
    const add = () =>
      this.prisma.$transaction(async (tx) => {
        const user = await tx.user.upsert({
          where: { email },
          create: { email },
          update: {},
          select: { id: true, passwordHash: true, platformRoles: { select: { role: true } } },
        });
        const member = await tx.weddingMember.create({
          data: { weddingId, userId: user.id, role },
          select,
        });
        const needsLink = user.passwordHash === null && user.platformRoles.length === 0;

        return {
          member: toMember(member),
          link: needsLink ? await this.links.issue(tx, user.id) : null,
        };
      });

    return mapPrismaErrors(add, {
      P2002: () => new ConflictException('Этот человек уже участвует в свадьбе'),
    });
  }

  async updateRole(
    weddingId: string,
    id: string,
    { role }: UpdateMemberRequest,
  ): Promise<WeddingMember> {
    const member = await mapPrismaErrors(
      () => this.prisma.weddingMember.update({ where: { id, weddingId }, data: { role }, select }),
      { P2025: notFound },
    );
    return toMember(member);
  }

  async createLink(weddingId: string, id: string): Promise<AccountLink> {
    return this.prisma.$transaction(async (tx) => {
      const member = await tx.weddingMember.findFirst({
        where: { id, weddingId },
        select: { userId: true, user: { select: { platformRoles: { select: { role: true } } } } },
      });
      if (!member) throw notFound();
      if (member.user.platformRoles.length > 0) {
        throw new ConflictException('Администратору платформы ссылки не выдаются');
      }
      return this.links.issue(tx, member.userId);
    });
  }

  // canRemoveAnyone — администратор платформы; остальным можно убрать только организатора
  async remove(weddingId: string, id: string, canRemoveAnyone: boolean): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const member = await tx.weddingMember.findFirst({
        where: { id, weddingId },
        select: { userId: true, role: true },
      });
      if (!member) throw notFound();
      if (!canRemoveAnyone && member.role !== 'PLANNER') {
        throw new ForbiddenException('Пара может удалить только организатора');
      }

      // роль в условии: её могли сменить после проверки
      const removed = await tx.weddingMember.deleteMany({
        where: { id, weddingId, role: member.role },
      });
      if (removed.count === 0) {
        throw new ConflictException('Участник уже изменён, обновите список');
      }

      // ссылка человека, не состоящего ни в одной свадьбе, больше не нужна
      if ((await tx.weddingMember.count({ where: { userId: member.userId } })) === 0) {
        await tx.accountLink.deleteMany({ where: { userId: member.userId } });
      }
    });
  }
}
