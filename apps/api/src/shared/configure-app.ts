import type { NestExpressApplication } from '@nestjs/platform-express';

// Стандартный предел тела JSON у Express — 100 КБ; список из 1000 строк импорта гостей
// (ADR-01) в него не входит. Схемы запросов ограничивают каждое поле, так что
// большее тело — только в пределах этих схем.
export const JSON_BODY_LIMIT = '2mb';

// Общая настройка приложения для main.ts и тестов; вызывается до listen
export function configureApp(app: NestExpressApplication): void {
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT });
}
