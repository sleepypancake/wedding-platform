import { Inject, Injectable } from '@nestjs/common';
import type { AccessRole, MeWedding } from '@wedding/contracts';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { permissionsOf } from './role-permissions.js';

@Injectable()
export class AccessService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  // Роль пользователя в свадьбе; null — свадьбы нет или он не участник
  async roleIn(user: AuthUser, weddingId: string): Promise<AccessRole | null> {
    if (user.isPlatformAdmin) {
      const wedding = await this.prisma.wedding.findUnique({
        where: { id: weddingId },
        select: { id: true },
      });
      return wedding ? 'PLATFORM_ADMIN' : null;
    }

    const member = await this.prisma.weddingMember.findUnique({
      where: { weddingId_userId: { weddingId, userId: user.id } },
      select: { role: true },
    });
    return member?.role ?? null;
  }

  // Свадьбы, доступные пользователю: администратору платформы — все
  async listWeddings(user: AuthUser): Promise<MeWedding[]> {
    const weddings = await this.prisma.wedding.findMany({
      where: user.isPlatformAdmin ? {} : { members: { some: { userId: user.id } } },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        members: { where: { userId: user.id }, select: { role: true } },
      },
      orderBy: [{ name: 'asc' }, { slug: 'asc' }],
    });

    return weddings.flatMap(({ id, name, slug, status, members }) => {
      const role = user.isPlatformAdmin ? 'PLATFORM_ADMIN' : members[0]?.role;

      return role ? [{ id, name, slug, status, role, permissions: permissionsOf(role) }] : [];
    });
  }
}
