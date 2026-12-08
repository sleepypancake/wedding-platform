import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';

describe('GET /health при запуске без переменных окружения', () => {
  let app: INestApplication;

  beforeEach(async () => {
    // /health не обращается к базе; тест с записью не должен сбрасывать DATABASE_URL:
    // тогда приложение подключится к рабочей wedding_dev
    vi.stubEnv('PORT', undefined);
    vi.stubEnv('DATABASE_URL', undefined);

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.listen(0);
  });

  afterEach(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });

  it('отвечает статусом ok', async () => {
    const response = await fetch(`${await app.getUrl()}/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });
});
