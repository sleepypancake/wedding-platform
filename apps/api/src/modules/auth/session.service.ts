import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { AuthUser } from './auth-user.js';

const DAY_MS = 24 * 60 * 60 * 1000;
// Сроки — ADR-01
export const SESSION_IDLE_MS = 7 * DAY_MS;
export const SESSION_MAX_MS = 30 * DAY_MS;
const RENEW_STEP_MS = DAY_MS;

// в базе только хеш: утечка таблицы не даёт готовых cookie
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class SessionService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  // null — пароль успели сменить, пока он проверялся
  async create(userId: string, passwordHash: string): Promise<string | null> {
    const token = randomBytes(32).toString('base64url');
    const now = new Date();

    await this.prisma.session.deleteMany({ where: { expiresAt: { lte: now } } });

    return this.prisma.$transaction(async (tx) => {
      // строка пользователя заблокирована до конца транзакции: user:password либо уже
      // сменил хеш, либо дождётся и удалит и эту сессию
      const [user] = await tx.$queryRaw<{ passwordHash: string }[]>`
        SELECT "passwordHash" FROM "User" WHERE "id" = ${userId}::uuid FOR SHARE`;
      if (user?.passwordHash !== passwordHash) return null;

      await tx.session.create({
        data: {
          userId,
          tokenHash: hashToken(token),
          createdAt: now,
          expiresAt: new Date(now.getTime() + SESSION_IDLE_MS),
        },
      });
      return token;
    });
  }

  // Возвращает пользователя действующей сессии и при необходимости продлевает её
  async authenticate(token: string): Promise<AuthUser | null> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: {
        user: { select: { id: true, email: true, platformRoles: { select: { role: true } } } },
      },
    });
    if (!session) return null;

    const now = Date.now();
    const deadline = session.createdAt.getTime() + SESSION_MAX_MS;
    if (session.expiresAt.getTime() <= now || deadline <= now) return null;

    const renewed = Math.min(now + SESSION_IDLE_MS, deadline);
    // запись в базу не чаще раза в сутки
    if (renewed - session.expiresAt.getTime() >= RENEW_STEP_MS) {
      // updateMany: сессию могли удалить выходом между чтением и записью
      await this.prisma.session.updateMany({
        where: { id: session.id },
        data: { expiresAt: new Date(renewed) },
      });
    }

    const { id, email, platformRoles } = session.user;
    return {
      id,
      email,
      isPlatformAdmin: platformRoles.some(({ role }) => role === 'PLATFORM_ADMIN'),
    };
  }

  async delete(token: string): Promise<void> {
    await this.prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
}
