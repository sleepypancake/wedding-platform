import { randomUUID } from 'node:crypto';
import { PassThrough } from 'node:stream';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { readPassword } from '../src/cli/read-password.js';
import { runCommand } from '../src/cli/run-command.js';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import { verifyPassword } from '../src/modules/auth/password.js';
import { testDatabaseUrl } from './db/test-database-url.js';

const prisma = new PrismaService({
  PORT: 3000,
  DATABASE_URL: testDatabaseUrl(),
  COOKIE_SECURE: true,
});
const run = (command: string, password = 'test-password-123') =>
  runCommand(command.split(' '), { prisma, readPassword: () => Promise.resolve(password) });

const runId = randomUUID();
const email = (name: string) => `${name}-${runId}@example.test`;
const slug = `test-${runId}`;

const findUser = (address: string) =>
  prisma.user.findUniqueOrThrow({
    where: { email: address },
    include: { platformRoles: true, memberships: { include: { wedding: true } } },
  });

afterAll(async () => {
  await prisma.wedding.deleteMany({ where: { slug: { startsWith: slug } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: `-${runId}@example.test` } } });
  await prisma.$disconnect();
});

describe('Команды учётных записей', () => {
  it('одной цепочкой создают администратора, свадьбу и участника', async () => {
    await run(`user:create --email ${email('admin')} --platform-admin`);
    await run(`wedding:create --name Test --slug ${slug}`);
    await run(`user:create --email ${email('couple')}`);
    await run(`member:add --email ${email('couple')} --wedding ${slug} --role COUPLE`);

    const admin = await findUser(email('admin'));
    const couple = await findUser(email('couple'));
    expect(admin.platformRoles.map(({ role }) => role)).toEqual(['PLATFORM_ADMIN']);
    expect(couple.platformRoles).toEqual([]);
    expect(couple.memberships).toMatchObject([{ role: 'COUPLE', wedding: { slug } }]);
    expect(couple.passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await verifyPassword(couple.passwordHash!, 'test-password-123')).toBe(true);
  });

  it('email сохраняется в нижнем регистре, а повторный отклоняется до ввода пароля', async () => {
    await run(`user:create --email ${email('Repeat').toUpperCase()}`);
    expect(await findUser(email('repeat'))).toBeDefined();

    const readSpy = vi.fn(() => Promise.resolve('test-password-123'));
    const again = runCommand(['user:create', '--email', email('Repeat')], {
      prisma,
      readPassword: readSpy,
    });

    await expect(again).rejects.toThrow(/уже есть/);
    expect(readSpy).not.toHaveBeenCalled();
  });

  it.each(['short', 'a'.repeat(129)])('отклоняет пароль недопустимой длины', async (password) => {
    await expect(run(`user:create --email ${email('length')}`, password)).rejects.toThrow(
      /от 12 до 128/,
    );
  });

  it('user:password меняет пароль и завершает все сессии пользователя', async () => {
    await run(`user:create --email ${email('reset')}`);
    await run(`user:create --email ${email('other')}`);
    const [reset, other] = [await findUser(email('reset')), await findUser(email('other'))];
    const expiresAt = new Date(Date.now() + 60_000);
    await prisma.session.createMany({
      data: [reset.id, reset.id, other.id].map((userId) => ({
        userId,
        expiresAt,
        tokenHash: randomUUID(),
      })),
    });

    await run(`user:password --email ${email('reset')}`, 'another-password-123');

    const updated = await findUser(email('reset'));
    expect(await verifyPassword(updated.passwordHash!, 'another-password-123')).toBe(true);
    expect(await prisma.session.count({ where: { userId: reset.id } })).toBe(0);
    expect(await prisma.session.count({ where: { userId: other.id } })).toBe(1);
  });

  it('сообщает о неизвестных пользователе и свадьбе и повторном участии', async () => {
    await run(`user:create --email ${email('member')}`);
    await run(`wedding:create --name Test --slug ${slug}-m`);
    const add = (address: string, wedding: string) =>
      run(`member:add --email ${address} --wedding ${wedding} --role PLANNER`);

    await expect(add(email('nobody'), `${slug}-m`)).rejects.toThrow(/Пользователя .* нет/);
    await expect(add(email('member'), `${slug}-unknown`)).rejects.toThrow(/Свадьбы .* нет/);
    await add(email('member'), `${slug}-m`);
    await expect(add(email('member'), `${slug}-m`)).rejects.toThrow(/уже участвует/);
    await expect(run(`wedding:create --name Test --slug ${slug}-m`)).rejects.toThrow(/уже есть/);
    await expect(run(`user:password --email ${email('nobody')}`)).rejects.toThrow(/нет/);
  });

  it.each([
    'unknown',
    'constructor',
    'user:create --email a@example.test secret-value-123',
    'user:create --password=secret-value-123',
  ])('на «%s» показывает справку и не повторяет аргументы', async (command) => {
    const error = await run(command).catch((reason: Error) => reason.message);

    expect(error).toMatch(/^Команды:/);
    expect(error).not.toContain('secret');
  });

  it('база не принимает email с заглавными буквами в обход команд', async () => {
    const create = prisma.user.create({
      data: { email: email('Upper'), passwordHash: 'test-hash' },
    });

    await expect(create).rejects.toThrow(/User_email_lowercase_check/);
  });
});

describe('readPassword', () => {
  function streams(isTTY: boolean) {
    const input = Object.assign(new PassThrough(), { isTTY, setRawMode: () => {} });
    const output = new PassThrough();
    let printed = '';
    output.on('data', (chunk: Buffer) => (printed += chunk.toString()));
    return { input, output, printed: () => printed };
  }

  // набирает следующую строку, когда появляется приглашение
  function typeLines(io: ReturnType<typeof streams>, lines: string[]) {
    io.output.on('data', () => {
      const line = lines.shift();
      if (line !== undefined) setImmediate(() => io.input.write(line));
    });
  }

  it('из конвейера берёт первую строку и ничего не печатает', async () => {
    const io = streams(false);
    io.input.end('test-password-123\nвторая строка\n');

    expect(await readPassword(io.input, io.output)).toBe('test-password-123');
    expect(io.printed()).toBe('');
  });

  it('с терминала спрашивает дважды и не показывает набранное', async () => {
    const io = streams(true);
    typeLines(io, ['test-password-123\r', 'test-password-123\r']);

    expect(await readPassword(io.input, io.output)).toBe('test-password-123');
    expect(io.printed()).toContain('Повторите пароль');
    expect(io.printed()).not.toContain('test-password');
  });

  it('отклоняет несовпадающий повтор', async () => {
    const io = streams(true);
    typeLines(io, ['test-password-123\r', 'test-password-124\r']);

    await expect(readPassword(io.input, io.output)).rejects.toThrow(/не совпадают/);
  });

  it('Ctrl+C отменяет ввод', async () => {
    const io = streams(true);
    typeLines(io, ['test\u0003']);

    await expect(readPassword(io.input, io.output)).rejects.toThrow(/не введён/);
  });

  it('пустой stdin — ошибка', async () => {
    const io = streams(false);
    io.input.end();

    await expect(readPassword(io.input, io.output)).rejects.toThrow(/не введён/);
  });
});
