import { defineConfig, devices } from '@playwright/test';
import { testDatabaseUrl } from './apps/api/test/db/test-database-url.js';

// Свои порты, чтобы прогон не пересекался с запущенным `pnpm dev`.
export const API_URL = 'http://localhost:3100';
export const ADMIN_URL = 'http://localhost:5174';
export const SITE_URL = 'http://localhost:3101';

// Проверяется результат `pnpm build`; запуск целиком — `pnpm test:e2e`.
export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  forbidOnly: Boolean(process.env.CI),
  use: { trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: devices['Desktop Chrome'] }],
  webServer: [
    {
      // только тестовая база: сценарии не должны менять данные разработки
      command: 'pnpm --filter @wedding/api db:migrate && pnpm --filter @wedding/api start',
      url: `${API_URL}/health`,
      env: { PORT: new URL(API_URL).port, DATABASE_URL: testDatabaseUrl() },
    },
    {
      command: `pnpm --filter @wedding/admin exec vite preview --port ${new URL(ADMIN_URL).port}`,
      url: ADMIN_URL,
      env: { API_URL, WEDDING_NO_DOTENV: '1' },
    },
    {
      command: `pnpm --filter @wedding/site-demo exec next start --port ${new URL(SITE_URL).port}`,
      url: SITE_URL,
      env: { API_URL, __NEXT_PROCESSED_ENV: 'true' },
    },
  ],
});
