---
feature: "auth"
category: "core"
access: "Вход, выход и приём ссылки для пароля — все; me — вошедшие; команды — доступ к терминалу и базе"
source: "apps/api/src/modules/auth/auth.controller.ts"
module: AuthModule
tags:
  - wedding-platform
  - фича
  - core
---

> [[02-Функциональность|← Назад к функциональности]]

# auth

Вход в админку по email и паролю, выход и сведения о текущем пользователе. API по умолчанию закрыт; учётные записи заводятся командами в терминале или при добавлении участника ([[wedding-members]]).

## Использование

```
POST /auth/login   {"email":"couple@example.test","password":"<пароль>"}
POST /auth/logout
GET  /auth/me
POST /auth/accept-link {"token":"<токен из ссылки>","password":"<пароль>"}
```

Из админки те же адреса идут с префиксом `/api`. Команды учётных записей и первый вход — корневой `README.md` → «Первый вход в админку».

## Описание

### Эндпоинты

| Эндпоинт | Успех | Ошибки |
|---|---|---|
| `POST /auth/login` | 200, как у `me`, и cookie сессии | 400 тело, 401 неверные данные, 403 чужой источник, 429 лимит |
| `POST /auth/logout` | 204, сессия удалена или её не было | 403 чужой источник |
| `GET /auth/me` | 200: `email`, `isPlatformAdmin`, свадьбы со статусом, ролью и правами | 401 нет действующей сессии |
| `POST /auth/accept-link` | 200: `email`; пароль задан | см. [[wedding-members]] |

- Схемы — `packages/contracts/src/auth.ts`. Email обрезается по краям и приводится к нижнему регистру; в базе это проверяет `CHECK`.
- У добавленного участника пароля нет, пока он не принял ссылку: вход невозможен.
- Неизвестный email, отсутствующий и неверный пароль дают один ответ; для неизвестного проверяется фиктивный хеш, чтобы не выдать учётную запись временем ответа.
- Ответы `login`, `me` и `accept-link` — с `Cache-Control: no-store`.
- Администратор платформы получает все свадьбы с ролью `PLATFORM_ADMIN` — [[wedding-access]].

### Сессии и пароли

| Параметр | Значение | Источник (`apps/api/src/modules/auth/`, если не указано иное) |
|---|---|---|
| Срок без активности | 7 дней | `session.service.ts` |
| Предельный срок от входа и `Max-Age` cookie | 30 дней | `session.service.ts`, `auth.controller.ts` |
| Продление в базе | не чаще раза в сутки | `session.service.ts` |
| Лимит входа на email | 10 за 15 минут | `login-throttle.ts` |
| Лимит входа на IP | 30 за 15 минут | `login-throttle.ts` |
| Длина пароля при задании | 12–128 символов | `packages/contracts/src/auth.ts` |
| Argon2id | 19 МиБ, 2 прохода, 1 поток | `password.ts` |

- Токен — 32 случайных байта: в cookie сам токен, в таблице `Session` только SHA-256.
- Cookie: `HttpOnly`, `SameSite=Lax`, `Path=/`, без `Domain`. При `COOKIE_SECURE=true` (по умолчанию в конфиге; скрипт `pnpm dev` API ставит `false`, потому что ключ для разработки запрещён при `true`) — `__Host-wedding_session` с `Secure`, иначе `wedding_session`.
- Просроченные сессии удаляются при следующем входе.
- Сессия не открывается, если пароль сменили, пока он проверялся.
- Счётчики попыток — в памяти процесса: перезапуск их обнуляет, при нескольких экземплярах API их нужно вынести. Успешные входы тоже считаются.

### Защита

- Всё API закрыто: открытые маршруты помечены `@Public()` (`/health`, вход, выход, приём ссылки).
- Изменяющий запрос (не `GET`, `HEAD`, `OPTIONS`) отклоняется с 403, если `Sec-Fetch-Site` не `same-origin` и не `none`; без этого заголовка `Origin`, если он есть, должен совпадать с `Host`.
- Ошибка разбора JSON отдаётся без текста парсера: в нём может оказаться пароль (`apps/api/src/shared/invalid-json.filter.ts`).

### Админка

- Без входа: `/login` ([[design/screens/admin-login|экран входа]]) и `/accept-link` ([[design/screens/admin-accept-link|задание пароля]]).
- После входа: `/` ([[design/screens/admin-home|главная]]) и страницы свадьбы ([[weddings]]). Остальные адреса ведут на `/`, без сессии — на `/login`.
- Сведения о входе берутся только из `GET /auth/me`; 401 на любой запрос, кроме самого входа, возвращает на `/login`.

### Команды учётных записей

`apps/api/src/cli/`: `user:create`, `user:password`, `wedding:create`, `member:add`.

- Пароль спрашивается скрытым вводом дважды; не из терминала — первая строка stdin. Из аргументов не берётся.
- `user:password` завершает все сессии пользователя и отменяет выданную ему ссылку.
- Повторный email, занятый slug, повторное участие, неизвестный пользователь или свадьба — сообщение и код выхода 1.

Обоснования: [[plans/admin-auth/adr/adr-01|сессии и CSRF]], [[plans/admin-auth/adr/adr-02|пароли]], [[plans/admin-auth/adr/adr-04|учётные записи]], [[adr/adr-2026-12-08-admin-auth|решения реализации]].

Не реализованы: регистрация, восстановление пароля по почте (сброс — только ссылкой от администратора), второй фактор.

## Доступ

**Все** — `POST /auth/login`, `POST /auth/logout` и `POST /auth/accept-link` (`@Public()`). **Вошедшие** — `GET /auth/me` (`SessionGuard`), без сессии 401. Команды не проверяют права: их выполняет тот, у кого есть терминал и доступ к базе.

## Интеграции

- [[04-Интеграции#PostgreSQL|PostgreSQL]] — пользователи, роли платформы, сессии.

## Sequence-диаграмма

```mermaid
sequenceDiagram
    actor User as Пользователь
    participant Admin as Админка
    participant API
    participant DB as PostgreSQL

    User->>Admin: Email и пароль
    Admin->>API: POST /api/auth/login (прокси отрезает /api)
    alt чужой источник
        API-->>Admin: 403
    else превышен лимит попыток
        API-->>Admin: 429
    else
        API->>DB: Пользователь по email
        API->>API: Проверка Argon2id (неизвестный email — фиктивный хеш)
        alt неверные данные
            API-->>Admin: 401
        else верные
            API->>DB: Удаление просроченных сессий
            API->>DB: Транзакция: хеш пароля не изменился, новая сессия
            API->>DB: Свадьбы пользователя
            API-->>Admin: 200 email, свадьбы, права и cookie
        end
    end

    Admin->>API: GET /auth/me с cookie
    API->>DB: Сессия по SHA-256 токена
    alt нет или просрочена
        API-->>Admin: 401, админка открывает /login
    else действует
        opt срок можно сдвинуть на сутки и больше
            API->>DB: Продление
        end
        API->>DB: Свадьбы пользователя
        API-->>Admin: 200
    end

    User->>Admin: «Выйти»
    Admin->>API: POST /auth/logout
    API->>DB: Удаление сессии
    API-->>Admin: 204, cookie очищена
```

## Исходный файл

`apps/api/src/modules/auth/auth.controller.ts`

## См. также

- [[wedding-access]] — доступ к данным свадьбы после входа
- [[wedding-members]] — участники и ссылки для пароля
- [[health]] — открытый эндпоинт
- [[03-Доступы|Доступы]]
