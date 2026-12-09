import { parseArgs, type ParseArgsOptionsConfig } from 'node:util';
import {
  emailSchema,
  newPasswordSchema,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  weddingNameSchema,
  weddingRoleSchema,
  weddingSlugSchema,
} from '@wedding/contracts';
import type { z } from 'zod';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import type { FileStorage } from '../infrastructure/storage/file-storage.js';
import { cleanupMedia, formatCleanupReport } from '../modules/gallery/media-cleanup.js';
import { hashPassword } from '../modules/auth/password.js';
import { CliError } from './cli-error.js';

interface Dependencies {
  prisma: PrismaClient;
  readPassword: () => Promise<string>;
  // хранилище открывается только командам, которым оно нужно: настройки S3 остальным ни к чему
  storage?: () => FileStorage;
}

// Команды учётных записей — ADR-04
const USAGE = `Команды:
  user:create --email <email> [--platform-admin]
  user:password --email <email>
  wedding:create --name <название> --slug <slug>
  member:add --email <email> --wedding <slug> --role COUPLE|PLANNER
  media:cleanup [--apply]`;

const text = { type: 'string' } as const;
const flag = { type: 'boolean' } as const;

function parseOptions<T extends ParseArgsOptionsConfig>(args: string[], options: T) {
  try {
    return parseArgs({ args, options, allowPositionals: false }).values;
  } catch {
    // сообщение parseArgs повторяет лишний аргумент — им может оказаться пароль
    throw new CliError(USAGE);
  }
}

function check<T>(schema: z.ZodType<T>, value: unknown, problem: string): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new CliError(problem);
  return result.data;
}

const checkEmail = (value: unknown) => check(emailSchema, value, 'Укажите корректный --email');

async function askPasswordHash(readPassword: () => Promise<string>): Promise<string> {
  const password = check(
    newPasswordSchema,
    await readPassword(),
    `Пароль: от ${PASSWORD_MIN_LENGTH} до ${PASSWORD_MAX_LENGTH} символов`,
  );
  return hashPassword(password);
}

// повторная запись отклоняется базой: проверка «до» не спасает от гонки
async function createUnique<T>(create: () => PromiseLike<T>, problem: string): Promise<T> {
  try {
    return await create();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new CliError(problem);
    }
    throw error;
  }
}

async function findUser(prisma: PrismaClient, email: string) {
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) throw new CliError(`Пользователя ${email} нет`);
  return user;
}

type Command = (args: string[], dependencies: Dependencies) => Promise<string>;

const commands: Record<string, Command> = {
  async 'user:create'(args, { prisma, readPassword }) {
    const options = parseOptions(args, { email: text, 'platform-admin': flag });
    const email = checkEmail(options.email);
    const taken = `Пользователь ${email} уже есть`;
    // до запроса пароля, чтобы не вводить его впустую
    if (await prisma.user.findUnique({ where: { email } })) throw new CliError(taken);
    const passwordHash = await askPasswordHash(readPassword);
    const platformRoles = options['platform-admin']
      ? { create: { role: 'PLATFORM_ADMIN' as const } }
      : undefined;

    await createUnique(
      () => prisma.user.create({ data: { email, passwordHash, platformRoles } }),
      taken,
    );

    return `Создан ${options['platform-admin'] ? 'администратор платформы' : 'пользователь'} ${email}`;
  },

  async 'user:password'(args, { prisma, readPassword }) {
    const options = parseOptions(args, { email: text });
    const email = checkEmail(options.email);
    const { id } = await findUser(prisma, email);
    const passwordHash = await askPasswordHash(readPassword);

    await prisma.$transaction([
      prisma.user.update({ where: { id }, data: { passwordHash } }),
      prisma.session.deleteMany({ where: { userId: id } }),
      // выданная раньше ссылка не должна сменить только что заданный пароль
      prisma.accountLink.deleteMany({ where: { userId: id } }),
    ]);

    return `Пароль ${email} изменён, все сессии завершены`;
  },

  async 'wedding:create'(args, { prisma }) {
    const options = parseOptions(args, { name: text, slug: text });
    const name = check(weddingNameSchema, options.name, 'Укажите --name: от 1 до 200 символов');
    const slug = check(
      weddingSlugSchema,
      options.slug,
      'Укажите --slug: латиница в нижнем регистре, цифры и дефисы, до 63 символов',
    );

    await createUnique(
      () => prisma.wedding.create({ data: { name, slug } }),
      `Свадьба со slug ${slug} уже есть`,
    );

    return `Создана свадьба «${name}» (${slug})`;
  },

  async 'member:add'(args, { prisma }) {
    const options = parseOptions(args, { email: text, wedding: text, role: text });
    const email = checkEmail(options.email);
    const slug = check(weddingSlugSchema, options.wedding, 'Укажите --wedding <slug>');
    const role = check(weddingRoleSchema, options.role, 'Укажите --role COUPLE или PLANNER');
    const user = await findUser(prisma, email);
    const wedding = await prisma.wedding.findUnique({ where: { slug }, select: { id: true } });
    if (!wedding) throw new CliError(`Свадьбы со slug ${slug} нет`);

    await createUnique(
      () => prisma.weddingMember.create({ data: { weddingId: wedding.id, userId: user.id, role } }),
      `${email} уже участвует в свадьбе ${slug}`,
    );

    return `${email} добавлен в свадьбу ${slug} с ролью ${role}`;
  },

  // Файлы фото без записи и записи без файлов (ADR-05 галереи); по умолчанию только отчёт
  async 'media:cleanup'(args, { prisma, storage }) {
    const options = parseOptions(args, { apply: flag });
    if (!storage) throw new CliError('Хранилище недоступно в этом запуске');
    const apply = options.apply === true;
    let files: FileStorage;
    try {
      files = storage();
    } catch (error) {
      // сообщение конфигурации называет только имена переменных
      throw new CliError((error as Error).message);
    }
    const report = await cleanupMedia({ prisma, storage: files, apply });

    return formatCleanupReport(report, apply);
  },
};

export async function runCommand(argv: string[], dependencies: Dependencies): Promise<string> {
  const [name = '', ...args] = argv;
  const command = Object.hasOwn(commands, name) ? commands[name] : undefined;
  if (!command) throw new CliError(USAGE);

  return command(args, dependencies);
}
