---
feature: "guests"
category: "core"
access: "COUPLE | PLANNER | PLATFORM_ADMIN"
source: "apps/api/src/modules/guests/guests.controller.ts"
module: GuestsModule
tags:
  - wedding-platform
  - фича
  - core
---

> [[02-Функциональность|← Назад к функциональности]]

# guests

Список гостей свадьбы, сгруппированный по семьям: добавить, изменить, перенести, удалить.

## Использование

```
GET    /weddings/:weddingId/households
POST   /weddings/:weddingId/households                       {"name":"Семья Ивановых","guests":[{"firstName":"Анна"}]}
PATCH  /weddings/:weddingId/households/:householdId
DELETE /weddings/:weddingId/households/:householdId
POST   /weddings/:weddingId/households/:householdId/guests   {"firstName":"Пётр","isChild":true}
PATCH  /weddings/:weddingId/guests/:guestId                  {"householdId":"<uuid семьи>"}
DELETE /weddings/:weddingId/guests/:guestId
```

## Описание

| Эндпоинт | Право | Успех | Ошибки |
|---|---|---|---|
| `GET …/households` | `guests.view` | 200: семьи с гостями | — |
| `POST …/households` | `guests.edit` | 201 | 400, 409 предел списка |
| `PATCH`, `DELETE …/households/:householdId` | `guests.edit` | 200 / 204 | 400, 404 |
| `POST …/households/:householdId/guests` | `guests.edit` | 201 | 400, 404, 409 предел списка |
| `PATCH`, `DELETE …/guests/:guestId` | `guests.edit` | 200 / 204 | 400, 404 |

Общие ответы 401, 403, 404 — [[wedding-access]].

- Каждый запрос ограничен `weddingId`: чужие семья и гость — тот же 404, что несуществующие. Перенести гостя можно только в семью той же свадьбы.
- Гость всегда в семье. Одиночный гость — семья из одного человека: гости передаются вместе с новой семьёй и создаются одной транзакцией.
- Удаление семьи удаляет и её гостей.
- `plusOneAllowed` («может прийти с +1») бывает только у гостя, который в семье один. Когда в семье оказывается больше одного человека (создание, добавление, перенос), API снимает отметку без ошибки; запрос разрешить её такому гостю тоже вернёт `false`. После ухода остальных отметка не возвращается. Ответить «приду с +1» гость пока не может: RSVP не сделан.
- Семья: `name`, `contactEmail`, `contactPhone`, `notes`. Гость: `firstName`, `lastName`, `isChild`, `plusOneAllowed`, `notes`. Пустая строка и `null` стирают необязательное поле.
- Дата рождения не собирается и не отдаётся ([[plans/weddings-guests/adr/adr-03|ADR-03]]).
- Список отдаётся целиком, без страниц.

| Предел | Значение | Источник |
|---|---|---|
| Гостей на свадьбу | 1000 | `packages/contracts/src/guests.ts` |
| Семей на свадьбу | 1000 | там же |
| Гостей в одном запросе вместе с семьёй | 20 | там же |

Пределы проверяются под блокировкой строки свадьбы, поэтому одновременные добавления их не перешагивают.

### Админка

`/weddings/:weddingId/guests` ([[design/screens/admin-guests|гости]]): семьи с гостями, поиск по имени, окна добавления и изменения. Людей новой семьи вписывают в том же окне; незаполненное название составляется из имён («Михаил & Анна»).

Одиночный гость показывается без слов о семье (`isSolo` в `apps/admin/src/lib/guest-list.ts`): в семье один человек и она названа по его имени. Семья со своим названием остаётся семьёй и с одним человеком. Контакты такого гостя меняются в его окне, удаление убирает и семью из одного; когда к нему добавляют или подселяют второго, семья получает название из имён. Это несколько запросов подряд, не одна транзакция.

Не реализованы: импорт и выгрузка, приглашения и ответы гостей.

## Доступ

**COUPLE**, **PLANNER** — гости своей свадьбы; **PLATFORM_ADMIN** — всех.

## Интеграции

- [[04-Интеграции#PostgreSQL|PostgreSQL]] — `Household`, `Guest`.

## Sequence-диаграмма

```mermaid
sequenceDiagram
    actor User as Пользователь
    participant UI as Админка
    participant API
    participant DB as PostgreSQL

    User->>UI: Новая семья с гостями
    UI->>API: POST /weddings/:weddingId/households
    API->>DB: Транзакция: блокировка свадьбы, подсчёт
    alt предел достигнут
        API-->>UI: 409
    else
        API->>DB: Семья и гости
        API-->>UI: 201
        UI->>API: GET /weddings/:weddingId/households
    end
```

## Исходный файл

`apps/api/src/modules/guests/guests.controller.ts`

## См. также

- [[weddings]] — свадьба
- [[wedding-access]] — проверка прав
