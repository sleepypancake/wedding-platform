import { userInfo } from 'node:os';

// Адрес локальной базы: postgresql://localhost:5432/<database>.
// Имя пользователя подставляется как в libpq (PGUSER или пользователь ОС):
// Prisma CLI сам его не определяет и получает отказ в доступе.
export function localDatabaseUrl(database: string): string {
  const user = encodeURIComponent(process.env.PGUSER || userInfo().username);

  return `postgresql://${user}@localhost:5432/${database}`;
}
