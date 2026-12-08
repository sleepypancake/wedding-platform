import { Prisma } from '../generated/prisma/client.js';

// P2002 — повтор уникального значения, P2003 — нет связанной записи, P2025 — нет самой записи
type Code = 'P2002' | 'P2003' | 'P2025';

// Ожидаемый отказ базы превращается в понятный ответ API.
// Проверка «до записи» не заменяет это: между ними данные могут измениться.
export async function mapPrismaErrors<T>(
  run: () => PromiseLike<T>,
  errors: Partial<Record<Code, () => Error>>,
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      const replacement = errors[error.code as Code];
      if (replacement) throw replacement();
    }
    throw error;
  }
}
