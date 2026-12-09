import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { testDatabaseUrl } from './test-database-url.js';

export default function applyMigrations(): () => void {
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
    env: { ...process.env, DATABASE_URL: testDatabaseUrl() },
    stdio: 'pipe',
  });

  // временное хранилище файлов создаёт vitest.config.ts
  return () => {
    const dir = process.env.WEDDING_TEST_STORAGE_DIR;
    if (dir) rmSync(dir, { recursive: true, force: true });
  };
}
