import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/shared/config.js';

describe('loadConfig', () => {
  it('без переменных окружения берёт значения по умолчанию', () => {
    const config = loadConfig({});

    expect(config.PORT).toBe(3000);
    expect(config.DATABASE_URL).toMatch(/^postgresql:\/\/[^@]+@localhost:5432\/wedding_dev$/);
    expect(config.COOKIE_SECURE).toBe(true);
  });

  it('пустую строку считает отсутствием переменной', () => {
    expect(loadConfig({ PORT: '', DATABASE_URL: '' }).PORT).toBe(3000);
  });

  it('читает заданные значения', () => {
    const env = { PORT: '4000', DATABASE_URL: 'postgres://db.example.test:5432/app' };

    expect(loadConfig(env)).toEqual({
      PORT: 4000,
      DATABASE_URL: env.DATABASE_URL,
      COOKIE_SECURE: true,
    });
  });

  it('выключает Secure у cookie только явным false', () => {
    expect(loadConfig({ COOKIE_SECURE: 'false' }).COOKIE_SECURE).toBe(false);
    expect(() => loadConfig({ COOKIE_SECURE: '0' })).toThrow(/COOKIE_SECURE/);
  });

  it('называет некорректную переменную, не раскрывая значение', () => {
    const load = () => loadConfig({ DATABASE_URL: 'mysql://test-user:test-token@example.test/db' });

    expect(load).toThrow(/DATABASE_URL/);
    expect(load).not.toThrow(/test-token/);
  });
});
