import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { GALLERY_WEDDING, SITE_WEDDING } from './e2e/accounts';
import { testDatabaseUrl } from './apps/api/test/db/test-database-url.js';
import {
  TEST_INVITATION_TOKEN_KEY,
  TEST_MEDIA_URL_KEY,
  TEST_SITE_REVALIDATE_SECRET,
} from './apps/api/test/test-key.js';

// Свои порты, чтобы прогон не пересекался с запущенным `pnpm dev`.
export const API_URL = 'http://localhost:3100';
export const ADMIN_URL = 'http://localhost:5174';
export const SITE_URL = 'http://localhost:3101';
// Сайт dolce-vita на образце текстов: RSVP и галерея выключены, API и WEDDING_ID ему не нужны
export const DOLCE_URL = 'http://localhost:3102';
// Тот же сайт на живом API: наполнение свадьбы SITE_WEDDING из админки (план site-content)
export const DOLCE_LIVE_URL = 'http://localhost:3103';
// Тот же сайт без WEDDING_ID: один сервер на все свадьбы, свадьба — по адресу запроса
// (план site-domains). Домен платформы в e2e — localhost:3104, адреса сайтов — *.localhost:3104
export const DOLCE_HOSTS_URL = 'http://localhost:3104';
export const SITES_BASE_DOMAIN = new URL(DOLCE_HOSTS_URL).host;
// Закрытый порт: если сайт всё же обратится к API, запрос упадёт, а тест это заметит
const CLOSED_API_URL = 'http://localhost:3199';

// Файлы фото в e2e лежат во временной папке; global-setup очищает её перед прогоном
export const E2E_STORAGE_DIR = join(tmpdir(), 'wedding-e2e-storage');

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
      env: {
        PORT: new URL(API_URL).port,
        DATABASE_URL: testDatabaseUrl(),
        // общеизвестный тестовый ключ: нужен только для wedding_test
        INVITATION_TOKEN_KEY: TEST_INVITATION_TOKEN_KEY,
        MEDIA_URL_KEY: TEST_MEDIA_URL_KEY,
        STORAGE_DRIVER: 'local',
        STORAGE_DIR: E2E_STORAGE_DIR,
        // после публикации API сбрасывает кэш сайта dolce-vita на живом API
        SITE_REVALIDATE_SECRET: TEST_SITE_REVALIDATE_SECRET,
        // поддомены сайтов на localhost; DNS не нужен — адреса *.localhost проверяются сразу
        SITES_BASE_DOMAIN,
      },
    },
    {
      command: `pnpm --filter @wedding/admin exec vite preview --port ${new URL(ADMIN_URL).port}`,
      url: ADMIN_URL,
      env: { API_URL, WEDDING_NO_DOTENV: '1' },
    },
    {
      command: `pnpm --filter @wedding/site-demo exec next start --port ${new URL(SITE_URL).port}`,
      url: SITE_URL,
      env: { API_URL, WEDDING_ID: GALLERY_WEDDING.id, __NEXT_PROCESSED_ENV: 'true' },
    },
    {
      command: `pnpm --filter @wedding/site-dolce-vita exec next start --port ${new URL(DOLCE_URL).port}`,
      url: DOLCE_URL,
      // образец текстов (ADR-04 site-content): живое наполнение проверяет отдельный сайт ниже
      env: { API_URL: CLOSED_API_URL, CONTENT_SOURCE: 'fixtures', __NEXT_PROCESSED_ENV: 'true' },
    },
    {
      // кэш ответов API на диске переживает перезапуск и сборку: без очистки сайт сначала
      // показал бы опубликованное прошлым прогоном, хотя свадьба в базе создана заново.
      // Готовность — по статичному файлу: сайт поднимается до globalSetup, и открытие главной
      // положило бы в кэш публикацию прошлого прогона из ещё не очищенной базы
      command: `rm -rf sites/dolce-vita/.next/cache/fetch-cache && pnpm --filter @wedding/site-dolce-vita exec next start --port ${new URL(DOLCE_LIVE_URL).port}`,
      url: `${DOLCE_LIVE_URL}/art/bow.webp`,
      env: {
        API_URL,
        WEDDING_ID: SITE_WEDDING.id,
        SITE_REVALIDATE_SECRET: TEST_SITE_REVALIDATE_SECRET,
        __NEXT_PROCESSED_ENV: 'true',
      },
    },
    {
      // без WEDDING_ID: свадьбу выбирает адрес запроса. Готовность — по статичному файлу
      command: `pnpm --filter @wedding/site-dolce-vita exec next start --port ${new URL(DOLCE_HOSTS_URL).port}`,
      url: `${DOLCE_HOSTS_URL}/art/bow.webp`,
      env: {
        API_URL,
        SITE_REVALIDATE_SECRET: TEST_SITE_REVALIDATE_SECRET,
        __NEXT_PROCESSED_ENV: 'true',
      },
    },
  ],
});
