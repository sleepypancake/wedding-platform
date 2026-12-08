import { execFileSync } from 'node:child_process';
import { testDatabaseUrl } from '../apps/api/test/db/test-database-url.js';
import { COUPLE_EMAIL, PASSWORD, WEDDING } from './accounts';

// Выполняется после запуска серверов: миграции к этому моменту уже применены
export default function prepareAccounts(): void {
  const env = { ...process.env, DATABASE_URL: testDatabaseUrl() };
  const run = (command: string, args: string[], input?: string) => {
    execFileSync(command, args, { cwd: 'apps/api', env, input, stdio: 'pipe' });
  };
  const cli = (args: string[], input?: string) => run('node', ['dist/cli/main.js', ...args], input);

  run(
    'pnpm',
    ['exec', 'prisma', 'db', 'execute', '--stdin'],
    `DELETE FROM "User" WHERE "email" = '${COUPLE_EMAIL}';
     DELETE FROM "Wedding" WHERE "slug" = '${WEDDING.slug}';`,
  );
  cli(['user:create', '--email', COUPLE_EMAIL], `${PASSWORD}\n`);
  cli(['wedding:create', '--name', WEDDING.name, '--slug', WEDDING.slug]);
  cli(['member:add', '--email', COUPLE_EMAIL, '--wedding', WEDDING.slug, '--role', 'COUPLE']);
}
