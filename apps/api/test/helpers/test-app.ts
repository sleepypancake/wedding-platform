import { randomUUID } from 'node:crypto';
import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { WeddingRole } from '@wedding/contracts';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/shared/configure-app.js';
import { PrismaService } from '../../src/infrastructure/database/prisma.service.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { DomainVerifier } from '../../src/modules/site-domains/domain-verifier.js';

export const TEST_PASSWORD = 'test-password-123';

// Приложение на свободном порту. База — wedding_test из vitest.config.ts:
// DATABASE_URL в тестах с записью не сбрасывается.
export async function startTestApp(controllers: Type[] = []) {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
    controllers,
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  // тесты в настоящий DNS не ходят: проверку адресов подменяет сам тест
  app.get(DomainVerifier).dns = {
    cname: () => Promise.reject(new Error('DNS в тестах запрещён: подмените verifier.dns')),
    addresses: () => Promise.reject(new Error('DNS в тестах запрещён: подмените verifier.dns')),
  };
  await app.listen(0);

  return {
    app,
    url: (await app.getUrl()).replace('[::1]', 'localhost'),
    prisma: app.get(PrismaService),
  };
}

// Свои пользователи и свадьбы с уникальными именами и уборка за собой
export function testData(prisma: () => PrismaService) {
  const userIds: string[] = [];
  const weddingIds: string[] = [];
  const emails: string[] = [];
  let passwordHash: Promise<string> | undefined;

  return {
    // email для учётной записи, которую заведёт само API: она тоже будет убрана
    newEmail() {
      const email = `test-${randomUUID()}@example.test`;
      emails.push(email);
      return email;
    },

    // свадьба, созданная через API
    track(weddingId: string) {
      weddingIds.push(weddingId);
    },

    async createUser({ platformAdmin = false } = {}) {
      passwordHash ??= hashPassword(TEST_PASSWORD);
      const user = await prisma().user.create({
        data: {
          email: `test-${randomUUID()}@example.test`,
          passwordHash: await passwordHash,
          platformRoles: platformAdmin ? { create: { role: 'PLATFORM_ADMIN' } } : undefined,
        },
      });
      userIds.push(user.id);
      return user;
    },

    async createWedding(members: { userId: string; role: WeddingRole }[] = []) {
      const wedding = await prisma().wedding.create({
        data: {
          name: 'Test wedding',
          slug: `test-${randomUUID()}`,
          members: { create: members },
        },
      });
      weddingIds.push(wedding.id);
      return wedding;
    },

    async cleanUp() {
      await prisma().wedding.deleteMany({ where: { id: { in: weddingIds } } });
      await prisma().user.deleteMany({
        where: { OR: [{ id: { in: userIds } }, { email: { in: emails } }] },
      });
    },
  };
}

export function login(url: string, email: string, password = TEST_PASSWORD, headers = {}) {
  return fetch(`${url}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ email, password }),
  });
}

// Запрос с cookie и телом в JSON; тело ответа разбирается, если оно есть
export async function call<T = Record<string, unknown>>(
  url: string,
  path: string,
  { method = 'GET', cookie, body }: { method?: string; cookie?: string; body?: unknown } = {},
): Promise<{ status: number; body: T }> {
  const response = await fetch(`${url}${path}`, {
    method,
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();

  return { status: response.status, body: (text ? JSON.parse(text) : undefined) as T };
}

// значение для заголовка Cookie из ответа на вход
export function sessionCookie(response: Response): string {
  const cookie = response.headers.getSetCookie()[0]?.split(';')[0];
  if (!cookie) throw new Error(`Нет cookie сессии, ответ ${response.status}`);
  return cookie;
}
