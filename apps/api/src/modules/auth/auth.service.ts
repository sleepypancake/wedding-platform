import { randomBytes } from 'node:crypto';
import { Inject, Injectable, UnauthorizedException, type OnModuleInit } from '@nestjs/common';
import type { LoginRequest } from '@wedding/contracts';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { AuthUser } from './auth-user.js';
import { hashPassword, verifyPassword } from './password.js';

// один ответ на неизвестный email и неверный пароль
export const invalidCredentials = () => new UnauthorizedException('Неверный email или пароль');

@Injectable()
export class AuthService implements OnModuleInit {
  // Хеш для неизвестного email: ответ занимает столько же, сколько для известного (ADR-02)
  private dummyHash = '';

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async onModuleInit(): Promise<void> {
    this.dummyHash = await hashPassword(randomBytes(32).toString('base64url'));
  }

  // passwordHash — тот, с которым совпал пароль: по нему открывается сессия
  async checkCredentials({
    email,
    password,
  }: LoginRequest): Promise<{ user: AuthUser; passwordHash: string }> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { platformRoles: { select: { role: true } } },
    });
    // участник без пароля проверяется так же, как неизвестный email
    const valid = await verifyPassword(user?.passwordHash ?? this.dummyHash, password);

    if (!user?.passwordHash || !valid) throw invalidCredentials();

    return {
      user: {
        id: user.id,
        email: user.email,
        isPlatformAdmin: user.platformRoles.some(({ role }) => role === 'PLATFORM_ADMIN'),
      },
      passwordHash: user.passwordHash,
    };
  }
}
