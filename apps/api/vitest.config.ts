import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';
import { testDatabaseUrl } from './test/db/test-database-url.js';
import {
  TEST_INVITATION_TOKEN_KEY,
  TEST_MEDIA_URL_KEY,
  TEST_SITE_REVALIDATE_SECRET,
} from './test/test-key.js';

// Файлы тестов лежат во временной папке; global-setup убирает её по окончании прогона
const storageDir = mkdtempSync(join(tmpdir(), 'wedding-api-test-'));
process.env.WEDDING_TEST_STORAGE_DIR = storageDir;

export default defineConfig({
  // .env-файлы в тестах не загружаются
  envDir: false,
  // SWC вместо Oxc: NestJS нужны метаданные декораторов
  oxc: false,
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['test/**/*.test.ts'],
    // файлы тестов идут параллельно, а обработка фото нагружает процессор: запас по времени
    testTimeout: 20_000,
    globalSetup: ['test/db/global-setup.ts'],
    // приложение в любом тесте видит только тестовую базу и временное хранилище
    env: {
      DATABASE_URL: testDatabaseUrl(),
      INVITATION_TOKEN_KEY: TEST_INVITATION_TOKEN_KEY,
      MEDIA_URL_KEY: TEST_MEDIA_URL_KEY,
      SITE_REVALIDATE_SECRET: TEST_SITE_REVALIDATE_SECRET,
      STORAGE_DRIVER: 'local',
      STORAGE_DIR: storageDir,
    },
  },
});
