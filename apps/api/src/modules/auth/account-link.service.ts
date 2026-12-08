import { GoneException, Inject, Injectable } from '@nestjs/common';
import type { AcceptLinkRequest, AccountLink } from '@wedding/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { createToken, hashToken } from '../../shared/secret-token.js';
import { hashPassword } from './password.js';

export const ACCOUNT_LINK_TTL_MS = 72 * 60 * 60 * 1000;

// один ответ на неизвестную, использованную, отменённую и просроченную ссылку
const invalidLink = () => new GoneException('Ссылка недействительна или истекла');

// Одноразовые ссылки для задания и сброса пароля (ADR-01 свадеб)
@Injectable()
export class AccountLinkService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  // Новая ссылка отменяет прежнюю и завершает сессии
  async issue(tx: Prisma.TransactionClient, userId: string): Promise<AccountLink> {
    const token = createToken();
    const now = Date.now();
    const data = {
      tokenHash: hashToken(token),
      createdAt: new Date(now),
      expiresAt: new Date(now + ACCOUNT_LINK_TTL_MS),
    };

    await tx.accountLink.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    await tx.session.deleteMany({ where: { userId } });

    return { token, expiresAt: data.expiresAt.toISOString() };
  }

  // Задаёт пароль по ссылке и возвращает email, с которым затем входить
  async accept({ token, password }: AcceptLinkRequest): Promise<string> {
    const where = {
      tokenHash: hashToken(token),
      expiresAt: { gt: new Date() },
      // администраторам платформы пароль по ссылке не задаётся
      user: { platformRoles: { none: {} } },
    };
    const link = await this.prisma.accountLink.findFirst({
      where,
      select: { userId: true, user: { select: { email: true } } },
    });
    // до дорогого хеширования
    if (!link) throw invalidLink();
    const passwordHash = await hashPassword(password);

    await this.prisma.$transaction(async (tx) => {
      // из двух одновременных запросов ссылку удалит только один
      const used = await tx.accountLink.deleteMany({ where });
      if (used.count !== 1) throw invalidLink();

      await tx.user.update({ where: { id: link.userId }, data: { passwordHash } });
      await tx.session.deleteMany({ where: { userId: link.userId } });
    });

    return link.user.email;
  }
}
