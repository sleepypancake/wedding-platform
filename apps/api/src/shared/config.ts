import { z } from 'zod';
import { localDatabaseUrl } from './database-url.js';

const configSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z
    .url({ protocol: /^postgres(ql)?$/ })
    .default(() => localDatabaseUrl('wedding_dev')),
  // cookie сессии только по HTTPS; выключается лишь для локальной работы по http (ADR-01)
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
});

export type AppConfig = z.infer<typeof configSchema>;

export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  // пустая строка равносильна отсутствию переменной
  const defined = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));
  const result = configSchema.safeParse(defined);

  if (!result.success) {
    // только имена переменных и причины: значения могут содержать секреты
    const problems = result.error.issues.map(
      (issue) => `${issue.path.join('.')}: ${issue.message}`,
    );
    throw new Error(`Некорректные переменные окружения — ${problems.join('; ')}`);
  }

  return result.data;
}
