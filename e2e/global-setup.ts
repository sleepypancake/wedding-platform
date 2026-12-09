import { execFileSync } from 'node:child_process';
import { testDatabaseUrl } from '../apps/api/test/db/test-database-url.js';
import {
  ADMIN_EMAIL,
  COUPLE_EMAIL,
  INVITE_WEDDING,
  MEMBER_EMAIL,
  NEW_WEDDING,
  PASSWORD,
  PLANNER_EMAIL,
  WEDDING,
} from './accounts';

// Выполняется после запуска серверов: миграции к этому моменту уже применены
export default function prepareAccounts(): void {
  const env = { ...process.env, DATABASE_URL: testDatabaseUrl() };
  const run = (command: string, args: string[], input?: string) => {
    execFileSync(command, args, { cwd: 'apps/api', env, input, stdio: 'pipe' });
  };
  const cli = (args: string[], input?: string) => run('node', ['dist/cli/main.js', ...args], input);
  const emails = [ADMIN_EMAIL, COUPLE_EMAIL, MEMBER_EMAIL, PLANNER_EMAIL];

  run(
    'pnpm',
    ['exec', 'prisma', 'db', 'execute', '--stdin'],
    `DELETE FROM "User" WHERE "email" IN (${emails.map((email) => `'${email}'`).join(', ')});
     DELETE FROM "Wedding" WHERE "slug" IN ('${WEDDING.slug}', '${NEW_WEDDING.slug}', '${INVITE_WEDDING.slug}');`,
  );
  cli(['user:create', '--email', COUPLE_EMAIL], `${PASSWORD}\n`);
  cli(['user:create', '--email', ADMIN_EMAIL, '--platform-admin'], `${PASSWORD}\n`);
  cli(['wedding:create', '--name', WEDDING.name, '--slug', WEDDING.slug]);
  cli(['member:add', '--email', COUPLE_EMAIL, '--wedding', WEDDING.slug, '--role', 'COUPLE']);
  cli(['wedding:create', '--name', INVITE_WEDDING.name, '--slug', INVITE_WEDDING.slug]);
  cli([
    'member:add',
    '--email',
    COUPLE_EMAIL,
    '--wedding',
    INVITE_WEDDING.slug,
    '--role',
    'COUPLE',
  ]);
}
