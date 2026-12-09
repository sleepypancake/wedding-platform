import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { DEV_INVITATION_TOKEN_KEY, loadConfig, loadDatabaseConfig } from '../src/shared/config.js';
import { TEST_INVITATION_TOKEN_KEY } from './test-key.js';

const KEY = { INVITATION_TOKEN_KEY: TEST_INVITATION_TOKEN_KEY };

describe('loadConfig', () => {
  it('без необязательных переменных берёт значения по умолчанию', () => {
    const config = loadConfig(KEY);

    expect(config.PORT).toBe(3000);
    expect(config.DATABASE_URL).toMatch(/^postgresql:\/\/[^@]+@localhost:5432\/wedding_dev$/);
    expect(config.COOKIE_SECURE).toBe(true);
  });

  it('пустую строку считает отсутствием переменной', () => {
    expect(loadConfig({ ...KEY, PORT: '', DATABASE_URL: '' }).PORT).toBe(3000);
  });

  it('читает заданные значения', () => {
    const env = { PORT: '4000', DATABASE_URL: 'postgres://db.example.test:5432/app', ...KEY };

    expect(loadConfig(env)).toEqual({
      PORT: 4000,
      DATABASE_URL: env.DATABASE_URL,
      COOKIE_SECURE: true,
      INVITATION_TOKEN_KEY: TEST_INVITATION_TOKEN_KEY,
    });
  });

  it('выключает Secure у cookie только явным false', () => {
    expect(loadConfig({ ...KEY, COOKIE_SECURE: 'false' }).COOKIE_SECURE).toBe(false);
    expect(() => loadConfig({ ...KEY, COOKIE_SECURE: '0' })).toThrow(/COOKIE_SECURE/);
  });

  it('называет некорректную переменную, не раскрывая значение', () => {
    const load = () =>
      loadConfig({ ...KEY, DATABASE_URL: 'mysql://test-user:test-token@example.test/db' });

    expect(load).toThrow(/DATABASE_URL/);
    expect(load).not.toThrow(/test-token/);
  });
});

describe('INVITATION_TOKEN_KEY', () => {
  it('без ключа API не запускается', () => {
    expect(() => loadConfig({})).toThrow(/INVITATION_TOKEN_KEY/);
    expect(() => loadConfig({ INVITATION_TOKEN_KEY: '' })).toThrow(/INVITATION_TOKEN_KEY/);
  });

  it.each([
    ['слишком короткий', 'c2hvcnQ='],
    ['не base64', `${'!'.repeat(43)}=`],
    ['слишком длинный', `${TEST_INVITATION_TOKEN_KEY}AAAA`],
  ])('ключ «%s» отклоняется, а его значение не раскрывается', (_case, key) => {
    const load = () => loadConfig({ INVITATION_TOKEN_KEY: key });

    expect(load).toThrow(/INVITATION_TOKEN_KEY/);
    expect(load).not.toThrow(key);
  });

  it('ключ для разработки при COOKIE_SECURE=true не принимается', () => {
    const env = { INVITATION_TOKEN_KEY: DEV_INVITATION_TOKEN_KEY };

    expect(() => loadConfig(env)).toThrow(/INVITATION_TOKEN_KEY.*COOKIE_SECURE/);
    expect(() => loadConfig({ ...env, COOKIE_SECURE: 'true' })).toThrow(/COOKIE_SECURE=true/);
  });

  it('ключ для разработки принимается при COOKIE_SECURE=false', () => {
    const config = loadConfig({
      INVITATION_TOKEN_KEY: DEV_INVITATION_TOKEN_KEY,
      COOKIE_SECURE: 'false',
    });

    expect(config.INVITATION_TOKEN_KEY).toBe(DEV_INVITATION_TOKEN_KEY);
  });

  it('скрипт dev подставляет тот же ключ для разработки', async () => {
    const { scripts } = JSON.parse(
      await readFile(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { scripts: Record<string, string> };

    expect(scripts.dev).toContain(
      `INVITATION_TOKEN_KEY=\${INVITATION_TOKEN_KEY:-${DEV_INVITATION_TOKEN_KEY}}`,
    );
    expect(scripts.dev).toContain('COOKIE_SECURE=${COOKIE_SECURE:-false}');
  });
});

describe('loadDatabaseConfig', () => {
  it('командам учётных записей нужна только база, ключ приглашений не нужен', () => {
    expect(loadDatabaseConfig({}).DATABASE_URL).toMatch(/wedding_dev$/);
    expect(loadDatabaseConfig({ DATABASE_URL: 'postgres://db.example.test/app' })).toEqual({
      DATABASE_URL: 'postgres://db.example.test/app',
    });
  });

  it('не раскрывает значение некорректного адреса', () => {
    const load = () =>
      loadDatabaseConfig({ DATABASE_URL: 'mysql://test-user:test-token@x.test/db' });

    expect(load).toThrow(/DATABASE_URL/);
    expect(load).not.toThrow(/test-token/);
  });
});
