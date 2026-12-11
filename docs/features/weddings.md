---
feature: "weddings"
category: "core"
access: "Создание, slug, статус и адрес сайта свадьбы без сайта — PLATFORM_ADMIN; просмотр, настройки, срок ответа и языки сайта — COUPLE | PLANNER | PLATFORM_ADMIN"
source: "apps/api/src/modules/weddings/weddings.controller.ts"
module: WeddingsModule
tags:
  - wedding-platform
  - фича
  - core
---

> [[02-Функциональность|← Назад к функциональности]]

# weddings

Создание свадьбы из админки, её название, дата, часовой пояс, срок ответа гостей, адрес (slug), статус, адрес и языки сайта.

## Использование

```
POST  /weddings                        {"name":"Тестовая свадьба","slug":"test-wedding"}
GET   /weddings/:weddingId
PATCH /weddings/:weddingId             {"eventDate":"2027-06-12T13:00:00Z","timezone":"Europe/Moscow","rsvpDeadline":"2027-05-01T21:00:00Z"}
PATCH /weddings/:weddingId/management  {"status":"ACTIVE","siteUrl":"https://example.test"}
PUT   /weddings/:weddingId/languages   {"languages":["ru","en"]}
```

## Описание

| Эндпоинт | Право | Успех | Ошибки |
|---|---|---|---|
| `POST /weddings` | только администратор платформы (`@PlatformAdminOnly()`) | 201, свадьба | 400 тело, 409 занят slug |
| `GET /weddings/:weddingId` | `wedding.view` | 200 | — |
| `PATCH /weddings/:weddingId` | `settings.edit` | 200 | 400 |
| `PATCH /weddings/:weddingId/management` | `wedding.manage` | 200 | 400 (в том числе язык вне дизайна сайта), 409 занят slug или `siteUrl` у свадьбы с сайтом |
| `PUT /weddings/:weddingId/languages` | `settings.edit` | 200, свадьба | 400 пустой список, повтор или язык, которого нет у дизайна сайта |

Общие ответы 401, 403, 404 — [[wedding-access]].

- Свадьба в ответе: `id`, `name`, `slug`, `status`, `eventDate` (или `null`), `timezone`, `rsvpDeadline` (или `null`), `siteUrl` (или `null`), `languages`, `siteFrontendKey` (дизайн сайта свадьбы или `null` — сайта на платформе нет). Схемы — `packages/contracts/src/wedding.ts`.
- `status`: `DRAFT`, `ACTIVE`, `ARCHIVED`. Удаления свадьбы нет, вместо него — архив ([[plans/weddings-guests/adr/adr-02|ADR-02]]).
- `eventDate` — момент времени ISO 8601 со смещением, год 1900–2200; `null` стирает дату.
- `timezone` — имя из базы IANA (`Europe/Moscow`, `UTC`), проверяется через `Intl`; смещения вроде `+03:00` не принимаются. По умолчанию `Asia/Yerevan`.
- `slug` — латиница в нижнем регистре, цифры и одиночные дефисы, до 63 символов.
- Настройки (`WeddingSettings`) создаются вместе со свадьбой; у заведённой командой `wedding:create` появляются при первом изменении даты, пояса, срока ответа, адреса или языков сайта.
- `rsvpDeadline` — момент времени ISO 8601 со смещением (как `eventDate`): после него гости не меняют ответ, `null` — срока нет ([[rsvp]]). Меняется вместе с остальными настройками (`settings.edit`).
- `siteUrl` в ответе — адрес, от которого строятся ссылки приглашений ([[invitations]]): у свадьбы с сайтом — основной проверенный адрес сайта (только чтение, [[site-domains#Основной адрес и ссылки]]), без сайта — поле настроек `WeddingSettings.siteUrl`.
- `siteUrl` в `PATCH …/management` — адрес свадьбы без сайта на платформе (демо на `WEDDING_ID`): только источник (`https://example.test` или `http://localhost:3001`, до 200 символов, без пути; завершающий `/` отбрасывается, регистр приводится к нижнему); `null` стирает адрес. В ссылку с токеном попадает именно он, поэтому его меняет только администратор платформы (`wedding.manage`; [[plans/invitations-rsvp/adr/adr-02|ADR-02]]). При создании сайта он переносится в адреса сайта основным; у свадьбы с сайтом `siteUrl` в запросе — 409, адреса меняются в разделе «Сайт», блок «Адреса» ([[site-domains]]). Свадьба с сайтом, чей адрес перенести не удалось, сохраняет его в настройках запасным.
- `languages` — языки сайта, первый — основной: от 1 до 10 кодов без повторов, по умолчанию `["ru"]` ([[plans/invitations-rsvp/adr/adr-05|ADR-05]]). Меняют их пара, организатор и администратор (`PUT …/languages`, `settings.edit`; [[plans/site-domains/adr/adr-04|ADR-04 site-domains]]). У свадьбы с сайтом — только языки его дизайна, иначе 400; та же проверка — у `languages` в `PATCH …/management` (поле оставлено для совместимости). Выключение языка тексты наполнения и анкеты не стирает. Основной язык обязателен у текстов анкеты ([[rsvp-questions]]). Наполнение сайта публикуется на всех языках свадьбы; язык, которого нет у дизайна сайта, блокирует публикацию ([[site-content]]).
- Языки хранятся в `WeddingSettings.languages`; адреса свадьбы с сайтом — в `Domain` ([[site-domains]]).

### Админка

- `/` — свои свадьбы; администратору платформы — кнопка «Создать свадьбу» ([[design/screens/admin-home|главная]]).
- `/weddings/:weddingId` — настройки (в том числе срок ответа гостей и блок «Языки сайта» при `settings.edit`; в «Управлении» администратора платформы у свадьбы без сайта — поле адреса сайта, у свадьбы с сайтом — основной адрес и ссылка на блок «Адреса») и разделы «Гости», «Приглашения», «Ответы», «Анкета», «Сайт» ([[site-content]]), «Фото» ([[gallery]]), «Участники» ([[design/screens/admin-wedding|свадьба]]); разделы скрыты без нужного права.
- Дата и время вводятся и показываются в часовом поясе свадьбы, а не устройства (`apps/admin/src/lib/event-date.ts`).
- Форма настроек отправляет только то, что изменили в ней: сохранение названия не откатывает дату, изменённую другим участником.

## Доступ

**PLATFORM_ADMIN** — создание, `slug`, статус и адрес сайта свадьбы без сайта (`wedding.manage`). **COUPLE**, **PLANNER**, **PLATFORM_ADMIN** — просмотр, название, дата, пояс, срок ответа и языки сайта своей свадьбы (`settings.edit`). Адреса свадьбы с сайтом — [[site-domains]].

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
- [[invitations]] — приглашения; адрес и языки сайта нужны для ссылок
- [[site-domains]] — адреса сайта и основной адрес; языки сайта
- [[site-content]] — наполнение сайта на языках свадьбы, предпросмотр и сброс кэша по адресу сайта
- [[wedding-access]] — проверка прав
