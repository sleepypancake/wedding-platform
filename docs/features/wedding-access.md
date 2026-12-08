---
feature: "wedding-access"
category: "core"
access: "COUPLE | PLANNER | PLATFORM_ADMIN"
source: "apps/api/src/modules/access/wedding-access.guard.ts"
module: AccessModule
tags:
  - wedding-platform
  - фича
  - core
---

> [[02-Функциональность|← Назад к функциональности]]

# wedding-access

Проверка права пользователя на действие в конкретной свадьбе. Эндпоинту достаточно параметра `:weddingId` и нужного права.

Им пользуются [[weddings]], [[wedding-members]] и [[guests]].

## Использование

```ts
@Controller('weddings/:weddingId')
class GuestsController {
  @Get('guests')
  @RequirePermission('guests.view')
  list(@Param('weddingId') weddingId: string) {}
}
```

## Описание

- Проверяется право, а не роль: `can(role, permission)`. Имена прав — `packages/contracts/src/permissions.ts`, соответствие ролей и прав — только `apps/api/src/modules/access/role-permissions.ts`; таблица — [[03-Доступы]].
- Роль: администратору платформы — `PLATFORM_ADMIN` для любой существующей свадьбы, остальным — роль из `WeddingMember`.
- Порядок глобальных guard: источник запроса, сессия ([[auth]]), доступ к свадьбе.
- Действие вне конкретной свадьбы только для администратора платформы (создание свадьбы) помечается `@PlatformAdminOnly()`; остальным 403. Вместе с `:weddingId` или `@RequirePermission` маршрут закрыт всем.

| Случай | Ответ |
|---|---|
| Нет сессии | 401 |
| Не участник, свадьбы нет или `weddingId` не UUID | 404 |
| Участник без нужного права | 403 |
| Маршрут с `:weddingId` без `@RequirePermission` | 403 всем |
| Право на маршруте без `:weddingId` | 403 всем |
| `@Public()` на маршруте с `:weddingId` | 403 всем |

> [!warning] Новые эндпоинты
> Guard узнаёт свадьбу только по параметру с именем `weddingId`. Он проверяет доступ, но не фильтрует данные: запросы всё равно ограничиваются `weddingId`.

`GET /auth/me` отдаёт по каждой доступной свадьбе роль и список прав; админка матрицу не повторяет.

Обоснования: [[plans/admin-auth/adr/adr-03|ADR-03 прав]], [[adr/adr-2026-12-08-admin-auth|решения реализации]].

## Доступ

**COUPLE**, **PLANNER** — только своя свадьба; **PLATFORM_ADMIN** — все (`WeddingAccessGuard`, `@RequirePermission`).

## Интеграции

- [[04-Интеграции#PostgreSQL|PostgreSQL]] — свадьбы и участники.

## Sequence-диаграмма

```mermaid
sequenceDiagram
    participant Client as Клиент
    participant API as Guard API
    participant DB as PostgreSQL

    Client->>API: Запрос /weddings/:weddingId/... с cookie
    API->>DB: Сессия
    alt нет сессии
        API-->>Client: 401
    else на маршруте нет права
        API-->>Client: 403
    else
        API->>DB: Участие (администратору платформы — наличие свадьбы)
        alt не участник или свадьбы нет
            API-->>Client: 404
        else роль не даёт права
            API-->>Client: 403
        else право есть
            API-->>Client: Ответ обработчика
        end
    end
```

## Исходный файл

`apps/api/src/modules/access/wedding-access.guard.ts`

## См. также

- [[auth]] — вход и сессии
- [[03-Доступы|Доступы]]
