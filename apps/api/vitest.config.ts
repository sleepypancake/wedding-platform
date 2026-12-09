import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';
import { testDatabaseUrl } from './test/db/test-database-url.js';
import { TEST_INVITATION_TOKEN_KEY } from './test/test-key.js';

export default defineConfig({
  // .env-файлы в тестах не загружаются
  envDir: false,
  // SWC вместо Oxc: NestJS нужны метаданные декораторов
  oxc: false,
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/db/global-setup.ts'],
    // приложение в любом тесте видит только тестовую базу
    env: { DATABASE_URL: testDatabaseUrl(), INVITATION_TOKEN_KEY: TEST_INVITATION_TOKEN_KEY },
  },
});
