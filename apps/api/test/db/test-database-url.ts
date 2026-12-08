import { localDatabaseUrl } from '../../src/shared/database-url.js';

// DATABASE_URL намеренно не используется: тесты не должны попасть в рабочую базу.
export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL || localDatabaseUrl('wedding_test');

  // ошибки без самого адреса: в нём может быть пароль, а new URL() выводит его целиком
  if (!URL.canParse(url)) {
    throw new Error('TEST_DATABASE_URL: некорректный адрес базы');
  }
  if (!new URL(url).pathname.endsWith('_test')) {
    throw new Error('TEST_DATABASE_URL: имя тестовой базы должно оканчиваться на _test');
  }

  return url;
}
