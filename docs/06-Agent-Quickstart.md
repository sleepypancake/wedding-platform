---
title: "Agent Quickstart"
tags:
  - wedding-platform
  - agent-context
  - quickstart
aliases:
  - "Quickstart"
  - "Быстрый старт для агента"
category: quickstart
---

# Agent Quickstart

> [!tip] Для AI-агента
> Точка входа при старте сессии: минимальный контекст проекта. Правила агента
> (запреты, чек-лист, типы задач, карта плейбуков) — в `AGENTS.md` (загружается
> автоматически); сценарные правила — плейбуки `docs/playbooks/`. Формат доков —
> [[07-Шаблон-документации]]. Детали — по wikilinks; **не копируй содержимое
> других доков сюда**.

---

## Что делает проект

Wedding Platform — сайты-приглашения на свадьбу: общий API (NestJS, PostgreSQL)
и админка (React + Vite), у каждой свадьбы — свой фронтенд на Next.js.
Есть вход в админку ([[auth]]), права на свадьбу ([[wedding-access]]), свадьбы
([[weddings]]), участники ([[wedding-members]]), гости ([[guests]]) и [[health]].
Приглашений, RSVP, сайта и галереи в API пока нет.

---

## Структура проекта

`apps/api`, `apps/admin`, `sites/demo`, `packages/contracts`,
`packages/api-client`, `e2e` (pnpm workspaces, Node.js 24.15+, pnpm 10.34).
Новый сайт свадьбы — копия `sites/demo`. Подробнее: [[01-Архитектура]].
Решения — `docs/adr/`.

---

## Плейбуки, скиллы и субагенты

- **Плейбук** — повторяемая процедура `docs/playbooks/<topic>.md`; когда какой
  читать — `AGENTS.md` → «Карта плейбуков», каталог — `docs/playbooks/README.md`.
- **Скилл** — `.agents/skills/<name>/SKILL.md` (канон; нативные зеркала
  `.claude/skills`, `.cline/skills`, `.codex/skills`, `.opencode/skills`
  синхронизируются шаблоном); **субагент** — `.agents/subagents/<role>.md`.
  Роль с внутренними сервисами/доменом проекта остаётся локальной.
- Общие ассеты приезжают из шаблона (`init --skills=… --subagents=…`), обновления
  — `apply`, локальные улучшения → `tt-sync-template` (режим `backdiff`).
- Условия делегирования и контракты ролей — `docs/playbooks/using-subagents.md`
  (канон `AGENTS.md` → «Субагенты»); дизайн-процедуры DS1–DS3 —
  `docs/playbooks/design-artifact.md`, ревью — `design-review.md`.

> Подробнее: [[07-Шаблон-документации]] → «Плейбуки»

---

## Песочница: Git push через SSH-agent

Git push из Docker Sandbox (`sbx`) идёт через SSH-agent forwarding — приватный ключ остаётся на хосте, в песочницу пробрасывается только сокет. Настройка и диагностика — `README.md` → «Работа из песочницы (Docker Sandboxes)». ⛔ Не копировать приватный ключ в песочницу и не использовать `sbx secret` для SSH.

---

## Команды и тестирование

Подготовка окружения и запуск — `README.md` → «Быстрый старт для разработчика».
`.env` для локальной разработки не нужен.

```bash
pnpm test
```

Нужна запущенная PostgreSQL с базой `wedding_test`; миграции в неё применяются
сами.

```bash
pnpm lint
pnpm typecheck
pnpm build
pnpm test:e2e
```

Учётные записи и свадьбы заводятся командами `@wedding/api`: `user:create`,
`user:password`, `wedding:create`, `member:add`; порядок и первый вход —
`README.md` → «Первый вход в админку».

> [!warning] Пароли
> Настоящую учётную запись создаёт пользователь: агент не вводит и не видит
> пароли. Тесты используют только тестовые значения в `wedding_test`.

Новый эндпоинт закрыт по умолчанию; маршрут свадьбы требует `:weddingId` и
`@RequirePermission` — [[wedding-access]].

После изменения контракта API:

```bash
pnpm api:generate
```

После изменения `schema.prisma`:

```bash
pnpm --filter @wedding/api db:migrate:dev --name <имя>
```

> [!warning] `.env` и агент
> `pnpm dev` и `pnpm build` не отключают автозагрузку `.env` в Vite и Next.js:
> перед запуском учитывай ИБ-ограничения `AGENTS.md`.

> [!important]
> Каждая новая фича сопровождается unit-тестами (Vitest; сценарии в браузере —
> Playwright). Правила проверки кода — `AGENTS.md` («Проверка кода»), правила
> ENV — [[01-Архитектура#Переменные окружения]].

---

## Детальные документы

| Тема | Файл |
|---|---|
| Архитектура, структура, паттерны | [[01-Архитектура]] |
| Справочник всех фич | [[02-Функциональность]] |
| Доступы (RBAC) и интеграции | [[03-Доступы]], [[04-Интеграции]] |
| Sequence-диаграммы потоков | [[05-Sequence-диаграммы]] |
| Атомарные справки по фичам | `docs/features/` (фронтматтер — источник навигации: `category`, `access`, `source`, `module`) |
| Дизайн-слой | [[design/README]] |
