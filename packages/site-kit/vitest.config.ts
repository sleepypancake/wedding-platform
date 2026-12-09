import { defineConfig } from 'vitest/config';

export default defineConfig({
  // .env-файлы в тестах не загружаются
  envDir: false,
  test: { include: ['src/**/*.test.ts'] },
});
