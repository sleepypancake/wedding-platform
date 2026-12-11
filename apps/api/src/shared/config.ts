import { isIP } from 'node:net';
import { normalizeHostname } from '@wedding/contracts';
import { z } from 'zod';
import { localDatabaseUrl } from './database-url.js';

// Ключ шифрования ссылок для разработки: общеизвестен, его подставляет скрипт `dev`.
// Значение продублировано в package.json (проверяется тестом).
export const DEV_INVITATION_TOKEN_KEY = 'ZGV2LWtleS1vbmx5LWRvLW5vdC11c2UtaW4tcHJvZCE=';

// Ключ подписи ссылок на файлы и отметок доступа к альбомам (ADR-01, ADR-03): тоже для разработки
export const DEV_MEDIA_URL_KEY = 'ZGV2LW1lZGlhLWtleS1vbmx5LWRvLW5vdC11c2UtMSE=';

// 32 байта в base64: `openssl rand -base64 32`
const KEY_FORMAT = /^[A-Za-z0-9+/_-]{43}=?$/;
const KEY_PROBLEM = 'Нужны 32 байта в base64 (openssl rand -base64 32)';

const databaseUrl = z
  .url({ protocol: /^postgres(ql)?$/ })
  .default(() => localDatabaseUrl('wedding_dev'));

// Переменные, без которых драйвер s3 не работает (ADR-01)
const S3_REQUIRED = [
  'S3_ENDPOINT',
  'S3_BUCKET',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
] as const;

// Хранилище файлов (ADR-01): по умолчанию папка на диске, чтобы разработка и тесты
// ничего не настраивали. Относительный STORAGE_DIR считается от каталога запуска.
const storageFields = {
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_DIR: z.string().min(1).default('.local-storage'),
  S3_ENDPOINT: z.url().optional(),
  S3_BUCKET: z.string().min(1).optional(),
  S3_ACCESS_KEY_ID: z.string().min(1).optional(),
  S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  // R2 и подобные принимают «auto»
  S3_REGION: z.string().min(1).default('auto'),
};

// Ошибка называет только имена: значения могут быть секретами
function requireS3Variables(
  config: Partial<Record<(typeof S3_REQUIRED)[number], unknown>> & { STORAGE_DRIVER: string },
  context: z.RefinementCtx,
): void {
  if (config.STORAGE_DRIVER !== 's3') return;

  for (const name of S3_REQUIRED) {
    if (config[name] === undefined) {
      context.addIssue({
        code: 'custom',
        path: [name],
        message: 'Обязательна при STORAGE_DRIVER=s3',
      });
    }
  }
}

// Домен платформы для поддоменов сайтов (ADR-01 плана site-domains): example.test; для
// разработки — localhost с портом (localhost:3002), тогда сайтам доступны адреса *.localhost
const baseDomain = z
  .string()
  .transform((value) => value.trim().toLowerCase())
  .refine(
    (value) =>
      /^localhost(:\d{1,5})?$/.test(value) ||
      normalizeHostname(value, { allowLocal: true }) === value,
    'Нужен домен вида example.test без схемы и пути',
  );

// Адреса сервера для записей A/AAAA своих доменов: через запятую
const publicIps = z
  .string()
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean),
  )
  .refine((items) => items.every((item) => isIP(item) !== 0), 'Нужны IP-адреса через запятую');

const configSchema = z
  .object({
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DATABASE_URL: databaseUrl,
    // cookie сессии только по HTTPS; выключается лишь для локальной работы по http (ADR-01)
    COOKIE_SECURE: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
    // ключ шифрования токенов приглашений (ADR-02); без него API не запускается
    INVITATION_TOKEN_KEY: z.string().regex(KEY_FORMAT, KEY_PROBLEM),
    // ключ подписи ссылок на файлы и отметок доступа к альбомам (ADR-01, ADR-03)
    MEDIA_URL_KEY: z.string().regex(KEY_FORMAT, KEY_PROBLEM),
    // общий секрет с сайтами свадеб: после публикации API просит сайт обновиться (ADR-04 плана
    // site-content). Нет — просьба не отправляется, сайт обновится по таймеру
    SITE_REVALIDATE_SECRET: z.string().min(32, 'Не короче 32 символов').max(256).optional(),
    // домен платформы: поддомен <slug>.<домен> создаётся вместе с сайтом; нет — не создаётся
    SITES_BASE_DOMAIN: baseDomain.optional(),
    // адреса сервера сайтов: свой домен проходит проверку записью A/AAAA на один из них
    SITES_PUBLIC_IPS: publicIps.default([]),
    // внутренний адрес сервера сайтов (http://dolce-vita:3002): просьба обновиться уходит туда,
    // а не на адрес свадьбы — общий секрет не покидает сервер. Нет — на основной адрес сайта
    SITES_INTERNAL_URL: z.url({ protocol: /^https?$/ }).optional(),
    ...storageFields,
  })
  .superRefine(requireS3Variables)
  .refine(
    (config) => !config.COOKIE_SECURE || config.INVITATION_TOKEN_KEY !== DEV_INVITATION_TOKEN_KEY,
    {
      path: ['INVITATION_TOKEN_KEY'],
      message: 'Ключ для разработки нельзя использовать при COOKIE_SECURE=true',
    },
  )
  .refine((config) => !config.COOKIE_SECURE || config.MEDIA_URL_KEY !== DEV_MEDIA_URL_KEY, {
    path: ['MEDIA_URL_KEY'],
    message: 'Ключ для разработки нельзя использовать при COOKIE_SECURE=true',
  });

export type AppConfig = z.infer<typeof configSchema>;

// Командам учётных записей нужна только база: ключ приглашений им не требуется
const databaseConfigSchema = z.object({ DATABASE_URL: databaseUrl });

export type DatabaseConfig = z.infer<typeof databaseConfigSchema>;

// Команде очистки файлов нужны база и хранилище, остальные ключи — нет
const storageConfigSchema = z
  .object({ DATABASE_URL: databaseUrl, ...storageFields })
  .superRefine(requireS3Variables);

export type StorageConfig = z.infer<typeof storageConfigSchema>;

// пустая строка равносильна отсутствию переменной
const withoutEmpty = (env: NodeJS.ProcessEnv) =>
  Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));

function parseOrThrow<T>(schema: z.ZodType<T>, env: NodeJS.ProcessEnv): T {
  const result = schema.safeParse(withoutEmpty(env));

  if (!result.success) {
    // только имена переменных и причины: значения могут содержать секреты
    const problems = result.error.issues.map(
      (issue) => `${issue.path.join('.')}: ${issue.message}`,
    );
    throw new Error(`Некорректные переменные окружения — ${problems.join('; ')}`);
  }

  return result.data;
}

export const loadConfig = (env: NodeJS.ProcessEnv): AppConfig => parseOrThrow(configSchema, env);

export const loadDatabaseConfig = (env: NodeJS.ProcessEnv): DatabaseConfig =>
  parseOrThrow(databaseConfigSchema, env);

export const loadStorageConfig = (env: NodeJS.ProcessEnv): StorageConfig =>
  parseOrThrow(storageConfigSchema, env);
