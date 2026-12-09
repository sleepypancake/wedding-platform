import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // .env-файлы в тестах не загружаются
  envDir: false,
  resolve: {
    alias: { '@': fileURLToPath(new URL('.', import.meta.url)) },
  },
  // JSX собирается как в Next.js — автоматическим рантаймом
  oxc: { jsx: { runtime: 'automatic' } },
  test: {
    // компоненты — в jsdom, серверная логика — в обычном окружении
    environment: 'jsdom',
    include: ['lib/**/*.test.ts', 'content/**/*.test.ts', 'components/**/*.test.tsx'],
    setupFiles: ['test-setup.ts'],
  },
});
