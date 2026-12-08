---
feature: "health"
category: "api"
access: "Все"
source: "apps/api/src/modules/health/health.controller.ts"
module: HealthModule
tags:
  - wedding-platform
  - фича
  - api
---

> [[02-Функциональность|← Назад к функциональности]]

# health

Проверка того, что API запущен и отвечает. Админка и демо-сайт показывают по ней состояние API.

## Использование

```
GET /health

200 {"status":"ok"}
```

## Описание

- Ответ постоянный: `{ "status": "ok" }`. База данных и внешние системы не проверяются.
- Схема ответа — `healthResponseSchema` из `packages/contracts`; из неё строится OpenAPI (`apps/api/openapi.json`, `operationId: getHealth`), по которому генерируется `packages/api-client`.
- Админка показывает карточку состояния на главной после входа ([[auth]]). Она (`apps/admin/src/api-status.tsx`) запрашивает `/api/health` своего origin, прокси Vite отрезает `/api`. Состояния: «Проверяем API…», «API работает», «API недоступен»; кнопка «Проверить снова».
- Демо-сайт (`sites/demo/lib/api-status.ts`) запрашивает API с сервера Next.js при каждом открытии страницы, таймаут 3 с. Ошибка или таймаут — «API недоступен».

Адрес API задаётся переменной `API_URL` — [[01-Архитектура#Переменные окружения]].

## Доступ

Все, без входа: контроллер помечен `@Public()`.

## Интеграции

Внешних интеграций нет.

## Sequence-диаграмма

```mermaid
sequenceDiagram
    actor User as Посетитель
    participant Admin as Админка (браузер)
    participant Proxy as Прокси Vite
    participant Site as Демо-сайт (сервер Next.js)
    participant API

    User->>Admin: Открывает главную админки после входа
    Admin->>Proxy: GET /api/health
    Proxy->>API: GET /health
    API-->>Proxy: 200 status ok
    Proxy-->>Admin: 200 status ok
    Admin-->>User: «API работает»

    User->>Site: Открывает демо-сайт
    Site->>API: GET /health (таймаут 3 с)
    alt API ответил
        API-->>Site: 200 status ok
        Site-->>User: Страница, «API работает»
    else ошибка или таймаут
        Site-->>User: Страница, «API недоступен»
    end
```

## Исходный файл

`apps/api/src/modules/health/health.controller.ts`

## См. также

- [[01-Архитектура|Архитектура]]
- [[03-Доступы|Доступы]]
