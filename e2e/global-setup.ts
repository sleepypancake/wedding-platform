import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { testDatabaseUrl } from '../apps/api/test/db/test-database-url.js';
import { DOLCE_LIVE_URL, E2E_STORAGE_DIR } from '../playwright.config';
import {
  ADMIN_EMAIL,
  COUPLE_EMAIL,
  DOMAIN_WEDDINGS,
  DOMAINS_ADMIN_EMAIL,
  DOMAINS_COUPLE_EMAIL,
  GALLERY_WEDDING,
  IMPORT_TARGET_WEDDING,
  IMPORT_WEDDING,
  INVITE_WEDDING,
  LAYOUT_EMAIL,
  MEMBER_EMAIL,
  NEW_WEDDING,
  PASSWORD,
  PLANNER_EMAIL,
  SITE_WEDDING,
  WEDDING,
} from './accounts';

// Выполняется после запуска серверов: миграции к этому моменту уже применены
export default function prepareAccounts(): void {
  const env = { ...process.env, DATABASE_URL: testDatabaseUrl() };
  const run = (command: string, args: string[], input?: string) => {
    execFileSync(command, args, { cwd: 'apps/api', env, input, stdio: 'pipe' });
  };
  const cli = (args: string[], input?: string) => run('node', ['dist/cli/main.js', ...args], input);
  // файлы прошлого прогона не нужны: записи о них удаляются вместе со свадьбами ниже
  rmSync(E2E_STORAGE_DIR, { recursive: true, force: true });
  const emails = [
    ADMIN_EMAIL,
    COUPLE_EMAIL,
    LAYOUT_EMAIL,
    MEMBER_EMAIL,
    PLANNER_EMAIL,
    DOMAINS_ADMIN_EMAIL,
    DOMAINS_COUPLE_EMAIL,
  ];
  const slugs = [
    WEDDING,
    NEW_WEDDING,
    INVITE_WEDDING,
    GALLERY_WEDDING,
    IMPORT_WEDDING,
    IMPORT_TARGET_WEDDING,
    SITE_WEDDING,
    ...DOMAIN_WEDDINGS,
  ].map(({ slug }) => `'${slug}'`);

  run(
    'pnpm',
    ['exec', 'prisma', 'db', 'execute', '--stdin'],
    `DELETE FROM "User" WHERE "email" IN (${emails.map((email) => `'${email}'`).join(', ')});
     DELETE FROM "Wedding" WHERE "slug" IN (${slugs.join(', ')});`,
  );
  cli(['user:create', '--email', COUPLE_EMAIL], `${PASSWORD}\n`);
  cli(['user:create', '--email', ADMIN_EMAIL, '--platform-admin'], `${PASSWORD}\n`);
  cli(['wedding:create', '--name', WEDDING.name, '--slug', WEDDING.slug]);
  cli(['member:add', '--email', COUPLE_EMAIL, '--wedding', WEDDING.slug, '--role', 'COUPLE']);
  cli(['user:create', '--email', LAYOUT_EMAIL], `${PASSWORD}\n`);
  cli(['member:add', '--email', LAYOUT_EMAIL, '--wedding', WEDDING.slug, '--role', 'COUPLE']);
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
  cli(['wedding:create', '--name', GALLERY_WEDDING.name, '--slug', GALLERY_WEDDING.slug]);
  // у только что созданной свадьбы ещё нет участников и данных: идентификатор меняется безопасно
  run(
    'pnpm',
    ['exec', 'prisma', 'db', 'execute', '--stdin'],
    `UPDATE "Wedding" SET "id" = '${GALLERY_WEDDING.id}' WHERE "slug" = '${GALLERY_WEDDING.slug}';`,
  );
  cli([
    'member:add',
    '--email',
    COUPLE_EMAIL,
    '--wedding',
    GALLERY_WEDDING.slug,
    '--role',
    'COUPLE',
  ]);
  // сайт свадьбы — второй запуск dolce-vita на живом API: адрес, дата и пояс заданы заранее
  cli(['wedding:create', '--name', SITE_WEDDING.name, '--slug', SITE_WEDDING.slug]);
  run(
    'pnpm',
    ['exec', 'prisma', 'db', 'execute', '--stdin'],
    `UPDATE "Wedding" SET "id" = '${SITE_WEDDING.id}' WHERE "slug" = '${SITE_WEDDING.slug}';
     INSERT INTO "WeddingSettings" ("weddingId", "siteUrl", "eventDate", "timezone", "updatedAt")
     VALUES ('${SITE_WEDDING.id}', '${DOLCE_LIVE_URL}', '2027-06-02T12:00:00Z', 'Asia/Yerevan', now())
     ON CONFLICT ("weddingId") DO UPDATE SET "siteUrl" = EXCLUDED."siteUrl",
       "eventDate" = EXCLUDED."eventDate", "timezone" = EXCLUDED."timezone";`,
  );
  cli(['member:add', '--email', COUPLE_EMAIL, '--wedding', SITE_WEDDING.slug, '--role', 'COUPLE']);
  // адреса сайта: сайты и наполнение создаёт сам сценарий через API админки
  cli(['user:create', '--email', DOMAINS_ADMIN_EMAIL, '--platform-admin'], `${PASSWORD}\n`);
  cli(['user:create', '--email', DOMAINS_COUPLE_EMAIL], `${PASSWORD}\n`);
  for (const { id, name, slug } of DOMAIN_WEDDINGS) {
    cli(['wedding:create', '--name', name, '--slug', slug]);
    run(
      'pnpm',
      ['exec', 'prisma', 'db', 'execute', '--stdin'],
      `UPDATE "Wedding" SET "id" = '${id}' WHERE "slug" = '${slug}';`,
    );
  }
  cli([
    'member:add',
    '--email',
    DOMAINS_COUPLE_EMAIL,
    '--wedding',
    DOMAIN_WEDDINGS[0].slug,
    '--role',
    'COUPLE',
  ]);
  for (const { name, slug } of [IMPORT_WEDDING, IMPORT_TARGET_WEDDING]) {
    cli(['wedding:create', '--name', name, '--slug', slug]);
    cli(['member:add', '--email', COUPLE_EMAIL, '--wedding', slug, '--role', 'COUPLE']);
  }
}
