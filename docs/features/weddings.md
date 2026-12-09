---
feature: "weddings"
category: "core"
access: "Создание, slug и статус — PLATFORM_ADMIN; просмотр и настройки — COUPLE | PLANNER | PLATFORM_ADMIN"
source: "apps/api/src/modules/weddings/weddings.controller.ts"
module: WeddingsModule
tags:
  - wedding-platform
  - фича
  - core
---

> [[02-Функциональность|← Назад к функциональности]]

# weddings

Создание свадьбы из админки, её название, дата, часовой пояс, адрес (slug) и статус.

## Использование

```
POST  /weddings                        {"name":"Тестовая свадьба","slug":"test-wedding"}
GET   /weddings/:weddingId
PATCH /weddings/:weddingId             {"eventDate":"2027-06-12T13:00:00Z","timezone":"Europe/Moscow"}
PATCH /weddings/:weddingId/management  {"status":"ACTIVE"}
```

## Описание

| Эндпоинт | Право | Успех | Ошибки |
|---|---|---|---|
| `POST /weddings` | только администратор платформы (`@PlatformAdminOnly()`) | 201, свадьба | 400 тело, 409 занят slug |
| `GET /weddings/:weddingId` | `wedding.view` | 200 | — |
| `PATCH /weddings/:weddingId` | `settings.edit` | 200 | 400 |
| `PATCH /weddings/:weddingId/management` | `wedding.manage` | 200 | 400, 409 занят slug |

Общие ответы 401, 403, 404 — [[wedding-access]].

- Свадьба в ответе: `id`, `name`, `slug`, `status`, `eventDate` (или `null`), `timezone`. Схемы — `packages/contracts/src/wedding.ts`.
- `status`: `DRAFT`, `ACTIVE`, `ARCHIVED`. Удаления свадьбы нет, вместо него — архив ([[plans/weddings-guests/adr/adr-02|ADR-02]]).
- `eventDate` — момент времени ISO 8601 со смещением, год 1900–2200; `null` стирает дату.
- `timezone` — имя из базы IANA (`Europe/Moscow`, `UTC`), проверяется через `Intl`; смещения вроде `+03:00` не принимаются. По умолчанию `Asia/Yerevan`.
- `slug` — латиница в нижнем регистре, цифры и одиночные дефисы, до 63 символов.
- Настройки (`WeddingSettings`) создаются вместе со свадьбой; у заведённой командой `wedding:create` появляются при первом изменении даты или пояса.

### Админка

- `/` — свои свадьбы; администратору платформы — кнопка «Создать свадьбу» ([[design/screens/admin-home|главная]]).
- `/weddings/:weddingId` — настройки и разделы «Гости», «Участники» ([[design/screens/admin-wedding|свадьба]]).
- Дата и время вводятся и показываются в часовом поясе свадьбы, а не устройства (`apps/admin/src/lib/event-date.ts`).
- Форма настроек отправляет только то, что изменили в ней: сохранение названия не откатывает дату, изменённую другим участником.

## Доступ

**PLATFORM_ADMIN** — создание, `slug` и статус. **COUPLE**, **PLANNER**, **PLATFORM_ADMIN** — просмотр, название, дата и пояс своей свадьбы.

## Интеграции

- [[04-Интеграции#PostgreSQL|PostgreSQL]] — `Wedding`, `WeddingSettings`.

## Sequence-диаграмма

```mermaid
sequenceDiagram
    actor Admin as Администратор платформы
    participant UI as Админка
    participant API
    participant DB as PostgreSQL

    Admin->>UI: «Создать свадьбу»
    UI->>API: POST /weddings
    alt не администратор платформы
        API-->>UI: 403
    else slug занят
        API-->>UI: 409
    else
        API->>DB: Свадьба и настройки
        API-->>UI: 201
        UI->>API: GET /auth/me (обновить список свадеб)
    end
```

## Исходный файл

`apps/api/src/modules/weddings/weddings.controller.ts`

## См. также

- [[wedding-members]] — кто участвует в свадьбе
- [[guests]] — семьи и гости
- [[wedding-access]] — проверка прав
