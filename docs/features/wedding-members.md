---
feature: "wedding-members"
category: "core"
access: "Список и удаление — COUPLE (только PLANNER) | PLATFORM_ADMIN; добавление, роли и ссылки — PLATFORM_ADMIN; ссылка принимается без входа"
source: "apps/api/src/modules/members/members.controller.ts"
module: MembersModule
tags:
  - wedding-platform
  - фича
  - core
---

> [[02-Функциональность|← Назад к функциональности]]

# wedding-members

Участники свадьбы и одноразовые ссылки, по которым человек сам задаёт или сбрасывает пароль. Писем API не отправляет: ссылку передаёт администратор.

## Использование

```
GET    /weddings/:weddingId/members
POST   /weddings/:weddingId/members                 {"email":"couple@example.test","role":"COUPLE"}
PATCH  /weddings/:weddingId/members/:memberId       {"role":"PLANNER"}
POST   /weddings/:weddingId/members/:memberId/link
DELETE /weddings/:weddingId/members/:memberId
POST   /auth/accept-link                            {"token":"<токен>","password":"<пароль>"}
```

## Описание

| Эндпоинт | Право | Успех | Ошибки |
|---|---|---|---|
| `GET …/members` | `members.manage` | 200: `id`, `email`, `role`, `hasPassword` | — |
| `POST …/members` | `members.invite` | 201: `member` и `link` или `null` | 400, 409 уже участвует |
| `PATCH …/members/:memberId` | `members.invite` | 200 | 400, 404 |
| `POST …/members/:memberId/link` | `members.invite` | 201: `token`, `expiresAt` | 404, 409 администратор платформы |
| `DELETE …/members/:memberId` | `members.manage` | 204 | 403 пара удаляет не организатора, 404, 409 роль сменили во время удаления |
| `POST /auth/accept-link` | без входа | 200: `email` | 400, 403 чужой источник, 410 ссылка не годится, 429 лимит |

Общие ответы 401, 403, 404 — [[wedding-access]].

- Учётной записи с таким email нет — она создаётся без пароля. Ссылка возвращается только тому, у кого пароля нет; `hasPassword: false` означает «ещё не может войти».
- Администратору платформы ссылки не выдаются и не принимаются: иначе доступ к его записи получал бы тот, кто добавил его в свадьбу.
- Схемы — `packages/contracts/src/members.ts`.

### Ссылка для пароля

| Параметр | Значение | Источник (`apps/api/src/modules/auth/`) |
|---|---|---|
| Срок действия | 72 часа | `account-link.service.ts` |
| Лимит попыток принять ссылку на IP | как у входа на IP ([[auth]]) | `auth.controller.ts`, `login-throttle.ts` |

- Токен случайный, в таблице `AccountLink` — только его SHA-256; сам токен виден один раз, в ответе на выдачу.
- У пользователя не больше одной действующей ссылки: новая отменяет прежнюю.
- Ссылка одноразовая. Её отменяют также команда `user:password` и удаление человека из последней свадьбы.
- Выдача и принятие ссылки завершают все сессии пользователя. Старый пароль при выдаче не отключается: он действует, пока по ссылке не задан новый.
- Неизвестная, использованная, отменённая и просроченная ссылки дают один ответ 410.

### Админка

- `/weddings/:weddingId/members` ([[design/screens/admin-members|участники]]): ссылка показывается в окне, которое не закрывается нажатием мимо; повторно её не открыть, только выдать новую.
- Адрес ссылки — `/accept-link#<токен>` ([[design/screens/admin-accept-link|задание пароля]]). Часть после `#` на сервер не отправляется; после успеха она убирается из адресной строки.

Обоснования: [[plans/weddings-guests/adr/adr-01|ADR-01]], [[plans/weddings-guests/adr/adr-02|ADR-02]].

## Доступ

**PLATFORM_ADMIN** — всё. **COUPLE** — список участников и удаление организатора. **PLANNER** — раздела нет. `POST /auth/accept-link` открыт (`@Public()`): правом служит сам токен.

## Интеграции

- [[04-Интеграции#PostgreSQL|PostgreSQL]] — `User`, `WeddingMember`, `AccountLink`, `Session`.

## Sequence-диаграмма

```mermaid
sequenceDiagram
    actor Admin as Администратор платформы
    actor Person as Участник
    participant UI as Админка
    participant API
    participant DB as PostgreSQL

    Admin->>UI: Email и роль
    UI->>API: POST /weddings/:weddingId/members
    API->>DB: Транзакция: учётная запись, участие, хеш токена
    alt уже участвует
        API-->>UI: 409
    else
        API-->>UI: 201 участник и ссылка
        UI-->>Admin: Ссылка (один раз)
    end
    Admin->>Person: Передаёт ссылку сам

    Person->>UI: /accept-link#токен, новый пароль
    UI->>API: POST /auth/accept-link
    API->>DB: Ссылка по SHA-256 токена
    alt не годится
        API-->>UI: 410
    else
        API->>DB: Транзакция: удалить ссылку, задать пароль, завершить сессии
        API-->>UI: 200 email
        Person->>UI: Входит с email и паролем
    end
```

## Исходный файл

`apps/api/src/modules/members/members.controller.ts`

## См. также

- [[auth]] — вход и сессии
- [[weddings]] — свадьба
- [[wedding-access]] — проверка прав
