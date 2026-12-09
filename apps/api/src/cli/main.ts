import 'reflect-metadata';
import { PrismaService } from '../infrastructure/database/prisma.service.js';
import { loadDatabaseConfig } from '../shared/config.js';
import { CliError } from './cli-error.js';
import { readPassword } from './read-password.js';
import { runCommand } from './run-command.js';

const prisma = new PrismaService(loadDatabaseConfig(process.env));

try {
  console.log(
    await runCommand(process.argv.slice(2), {
      prisma,
      readPassword: () => readPassword(process.stdin, process.stderr),
    }),
  );
} catch (error) {
  if (error instanceof CliError) {
    console.error(error.message);
  } else {
    // без сообщения ошибки: Prisma может включить в него значения, в том числе хеш пароля
    const { code, name } = error as { code?: string; name?: string };
    console.error(
      `Команда не выполнена (${code ?? name}). Запущен ли PostgreSQL и применены ли миграции?`,
    );
  }
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
