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

Им пользуются [[weddings]], [[wedding-members]], [[guests]], [[invitations]], [[rsvp-questions]], раздел «Ответы» ([[rsvp]]), галерея ([[gallery]]) и наполнение сайта ([[site-content]]).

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

Права, которыми закрыты приглашения, ответы, галерея и сайт:

| Что | Право |
|---|---|
| Приглашения: список, ссылки, новая ссылка, отзыв, восстановление, «отправлено», состав ([[invitations]]) | `invitations.manage` |
| Ответы гостей — сводка и ответы по семьям ([[rsvp]]) | `guests.view` |
| Анкета: вопросы, порядок, выключение ([[rsvp-questions]]) | `settings.edit` |
| Срок ответа гостей (`PATCH /weddings/:weddingId`, [[weddings]]) | `settings.edit` |
| Адрес и языки сайта (`PATCH /weddings/:weddingId/management`) | `wedding.manage` — только администратор платформы |
| Язык приглашения семьи (`locale`, [[guests]]) | `guests.edit` |
| Альбомы, фото, очередь проверки, оригиналы, выбор альбома для фото гостей ([[gallery]], [[gallery-guest-uploads]]) | `gallery.manage` |
| Чтение модулей свадьбы `GALLERY` и `GUEST_UPLOADS` (`GET …/modules/:moduleKey`) | `wedding.view` |
| Включение и выключение модулей (поле `enabled` в `PUT …/modules/:moduleKey`) | `gallery.manage` на маршруте, поле принимается только при `wedding.manage` — администратор платформы |
| Наполнение сайта: черновик, сохранение раздела, фото, предпросмотр (`…/website`, [[site-content]]) | `content.edit` |
| Публикация и снятие с публикации (`…/website/publish`, `…/website/unpublish`) | `site.publish` — пара, организатор и администратор платформы |
| Создание сайта свадьбы с выбором дизайна (`POST …/website`) | `wedding.manage` — только администратор платформы |

Адрес сайта меняет только администратор платформы: он входит в ссылку с токеном, и подмена увела бы токен на чужой сайт ([[plans/invitations-rsvp/adr/adr-02|ADR-02]]); языки — потому что список должен совпадать с тем, что умеет сайт ([[plans/invitations-rsvp/adr/adr-05|ADR-05]]). Пара и организатор видят и то и другое в настройках.

Гость учётной записи не имеет и этим guard не проходит: маршруты `GET /guest/invitation` и `PUT /guest/rsvp` не содержат `:weddingId`, помечены `@Public()`, а доступ определяется токеном приглашения — [[rsvp]]. Так же устроены маршруты галереи для гостя (`/public/…`, `/guest/gallery`, `/gallery/albums/:albumId/photos`, `/guest/uploads`) и маршруты сервера сайта `/site/:siteWeddingId/…` ([[site-content]]): свадьба в открытом адресе называется `siteWeddingId`, а не `weddingId`, иначе guard принял бы маршрут за маршрут свадьбы ([[gallery]], [[gallery-guest-uploads]]).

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
