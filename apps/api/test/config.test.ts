import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import {
  DEV_INVITATION_TOKEN_KEY,
  DEV_MEDIA_URL_KEY,
  loadConfig,
  loadDatabaseConfig,
  loadStorageConfig,
} from '../src/shared/config.js';
import { TEST_INVITATION_TOKEN_KEY, TEST_MEDIA_URL_KEY } from './test-key.js';

const KEY = { INVITATION_TOKEN_KEY: TEST_INVITATION_TOKEN_KEY, MEDIA_URL_KEY: TEST_MEDIA_URL_KEY };
const S3 = {
  STORAGE_DRIVER: 's3',
  S3_ENDPOINT: 'https://s3.example.test',
  S3_BUCKET: 'test-bucket',
  S3_ACCESS_KEY_ID: 'test-api-key',
  S3_SECRET_ACCESS_KEY: 'test-secret-value',
};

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
      MEDIA_URL_KEY: TEST_MEDIA_URL_KEY,
      STORAGE_DRIVER: 'local',
      STORAGE_DIR: '.local-storage',
      S3_REGION: 'auto',
      SITES_PUBLIC_IPS: [],
    });
  });

  it('домен платформы и адреса сервера сайтов', () => {
    const config = loadConfig({
      ...KEY,
      SITES_BASE_DOMAIN: 'Sites.Example.TEST',
      SITES_PUBLIC_IPS: '192.0.2.10, 2001:DB8::10',
    });
    expect(config.SITES_BASE_DOMAIN).toBe('sites.example.test');
    expect(config.SITES_PUBLIC_IPS).toEqual(['192.0.2.10', '2001:db8::10']);
    // разработка: домен платформы на localhost с портом
    expect(loadConfig({ ...KEY, SITES_BASE_DOMAIN: 'localhost:3002' }).SITES_BASE_DOMAIN).toBe(
      'localhost:3002',
    );
    expect(() => loadConfig({ ...KEY, SITES_BASE_DOMAIN: 'https://example.test' })).toThrow(
      /SITES_BASE_DOMAIN/,
    );
    expect(() => loadConfig({ ...KEY, SITES_BASE_DOMAIN: 'example.test:8443' })).toThrow(
      /SITES_BASE_DOMAIN/,
    );
    expect(() => loadConfig({ ...KEY, SITES_PUBLIC_IPS: '192.0.2.10,example.test' })).toThrow(
      /SITES_PUBLIC_IPS/,
    );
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
    expect(() => loadConfig({ MEDIA_URL_KEY: TEST_MEDIA_URL_KEY })).toThrow(/INVITATION_TOKEN_KEY/);
    expect(() => loadConfig({ ...KEY, INVITATION_TOKEN_KEY: '' })).toThrow(/INVITATION_TOKEN_KEY/);
  });

  it.each([
    ['слишком короткий', 'c2hvcnQ='],
    ['не base64', `${'!'.repeat(43)}=`],
    ['слишком длинный', `${TEST_INVITATION_TOKEN_KEY}AAAA`],
  ])('ключ «%s» отклоняется, а его значение не раскрывается', (_case, key) => {
    const load = () => loadConfig({ ...KEY, INVITATION_TOKEN_KEY: key });

    expect(load).toThrow(/INVITATION_TOKEN_KEY/);
    expect(load).not.toThrow(key);
  });

  it('ключ для разработки при COOKIE_SECURE=true не принимается', () => {
    const env = { ...KEY, INVITATION_TOKEN_KEY: DEV_INVITATION_TOKEN_KEY };

    expect(() => loadConfig(env)).toThrow(/INVITATION_TOKEN_KEY.*COOKIE_SECURE/);
    expect(() => loadConfig({ ...env, COOKIE_SECURE: 'true' })).toThrow(/COOKIE_SECURE=true/);
  });

  it('ключ для разработки принимается при COOKIE_SECURE=false', () => {
    const config = loadConfig({
      ...KEY,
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

describe('MEDIA_URL_KEY', () => {
  it('без ключа API не запускается', () => {
    expect(() => loadConfig({ INVITATION_TOKEN_KEY: TEST_INVITATION_TOKEN_KEY })).toThrow(
      /MEDIA_URL_KEY/,
    );
    expect(() => loadConfig({ ...KEY, MEDIA_URL_KEY: '' })).toThrow(/MEDIA_URL_KEY/);
  });

  it('некорректный ключ отклоняется, а его значение не раскрывается', () => {
    const load = () => loadConfig({ ...KEY, MEDIA_URL_KEY: 'c2hvcnQ=' });

    expect(load).toThrow(/MEDIA_URL_KEY/);
    expect(load).not.toThrow('c2hvcnQ=');
  });

  it('ключ для разработки при COOKIE_SECURE=true не принимается', () => {
    const env = { ...KEY, MEDIA_URL_KEY: DEV_MEDIA_URL_KEY };

    expect(() => loadConfig(env)).toThrow(/MEDIA_URL_KEY.*COOKIE_SECURE=true/);
    expect(loadConfig({ ...env, COOKIE_SECURE: 'false' }).MEDIA_URL_KEY).toBe(DEV_MEDIA_URL_KEY);
  });

  it('скрипт dev подставляет тот же ключ для разработки', async () => {
    const { scripts } = JSON.parse(
      await readFile(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { scripts: Record<string, string> };

    expect(scripts.dev).toContain(`MEDIA_URL_KEY=\${MEDIA_URL_KEY:-${DEV_MEDIA_URL_KEY}}`);
  });
});

describe('хранилище файлов', () => {
  it('по умолчанию — папка на диске, настройки S3 не нужны', () => {
    const config = loadConfig(KEY);

    expect(config.STORAGE_DRIVER).toBe('local');
    expect(config.STORAGE_DIR).toBe('.local-storage');
    expect(config.S3_BUCKET).toBeUndefined();
  });

  it('драйвер s3 принимает полный набор переменных', () => {
    const config = loadConfig({ ...KEY, ...S3 });

    expect(config.STORAGE_DRIVER).toBe('s3');
    expect(config.S3_BUCKET).toBe('test-bucket');
  });

  it.each(['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'])(
    's3 без %s не стартует, ошибка называет только имя',
    (name) => {
      const load = () => loadConfig({ ...KEY, ...S3, [name]: undefined });

      expect(load).toThrow(new RegExp(name));
      expect(load).not.toThrow(/test-secret-value|test-api-key/);
    },
  );

  it('s3 без переменных называет сразу все недостающие', () => {
    expect(() => loadConfig({ ...KEY, STORAGE_DRIVER: 's3' })).toThrow(
      /S3_ENDPOINT.*S3_BUCKET.*S3_ACCESS_KEY_ID.*S3_SECRET_ACCESS_KEY/,
    );
  });

  it('неизвестный драйвер отклоняется', () => {
    expect(() => loadConfig({ ...KEY, STORAGE_DRIVER: 'gcs' })).toThrow(/STORAGE_DRIVER/);
  });

  it('команде очистки нужны база и хранилище, ключи не нужны', () => {
    expect(loadStorageConfig({}).STORAGE_DRIVER).toBe('local');
    expect(() => loadStorageConfig({ STORAGE_DRIVER: 's3' })).toThrow(/S3_BUCKET/);
    expect(loadStorageConfig(S3).S3_ENDPOINT).toBe('https://s3.example.test');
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
