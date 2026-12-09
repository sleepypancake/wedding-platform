import { z } from 'zod';
import { localDatabaseUrl } from './database-url.js';

// Ключ шифрования ссылок для разработки: общеизвестен, его подставляет скрипт `dev`.
// Значение продублировано в package.json (проверяется тестом).
export const DEV_INVITATION_TOKEN_KEY = 'ZGV2LWtleS1vbmx5LWRvLW5vdC11c2UtaW4tcHJvZCE=';

// 32 байта в base64: `openssl rand -base64 32`
const INVITATION_KEY_FORMAT = /^[A-Za-z0-9+/_-]{43}=?$/;

const databaseUrl = z
  .url({ protocol: /^postgres(ql)?$/ })
  .default(() => localDatabaseUrl('wedding_dev'));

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
    INVITATION_TOKEN_KEY: z
      .string()
      .regex(INVITATION_KEY_FORMAT, 'Нужны 32 байта в base64 (openssl rand -base64 32)'),
  })
  .refine(
    (config) => !config.COOKIE_SECURE || config.INVITATION_TOKEN_KEY !== DEV_INVITATION_TOKEN_KEY,
    {
      path: ['INVITATION_TOKEN_KEY'],
      message: 'Ключ для разработки нельзя использовать при COOKIE_SECURE=true',
    },
  );

export type AppConfig = z.infer<typeof configSchema>;

// Командам учётных записей нужна только база: ключ приглашений им не требуется
const databaseConfigSchema = z.object({ DATABASE_URL: databaseUrl });

export type DatabaseConfig = z.infer<typeof databaseConfigSchema>;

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
