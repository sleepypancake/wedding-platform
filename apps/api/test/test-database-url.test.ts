import { inspect } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testDatabaseUrl } from './db/test-database-url.js';

describe('testDatabaseUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('без TEST_DATABASE_URL указывает на локальную wedding_test', () => {
    vi.stubEnv('TEST_DATABASE_URL', undefined);

    expect(testDatabaseUrl()).toMatch(/@localhost:5432\/wedding_test$/);
  });

  it('отклоняет базу, имя которой не оканчивается на _test', () => {
    vi.stubEnv('TEST_DATABASE_URL', 'postgresql://db.example.test:5432/wedding_dev');

    expect(testDatabaseUrl).toThrow(/_test/);
  });

  it('не выводит некорректный адрес вместе с паролем', () => {
    vi.stubEnv('TEST_DATABASE_URL', 'postgresql://test-user:test-token#@/app_test');

    let thrown: unknown;
    try {
      testDatabaseUrl();
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(Error);
    expect(inspect(thrown)).not.toContain('test-token');
  });
});
