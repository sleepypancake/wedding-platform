# Changelog

## 0.3.0 — 2026-12-08

- Вход в админку по email и паролю: серверные сессии, защита от чужого источника,
  лимит попыток. API по умолчанию закрыт.
- Права на свадьбу: `@RequirePermission` для маршрутов с `:weddingId`.
- Команды `user:create`, `user:password`, `wedding:create`, `member:add`.
- Админка: страницы входа и главная (React Router, TanStack Query); вход
  `@wedding/api-client/react-query`.
- Миграция: email пользователя хранится только в нижнем регистре.
- Новая переменная `COOKIE_SECURE`.
- Доки фич `auth` и `wedding-access`; обновлена sequence-диаграмма фичи `health`.

## 0.2.0 — 2026-12-08

- Создан каркас монорепы (pnpm workspaces).
- API на NestJS: `GET /health`, OpenAPI.
- Схема БД PostgreSQL (Prisma) и первые миграции.
- Общие пакеты: контракты (Zod) и генерируемый API-клиент.
- Заготовки админки (React + Vite) и демо-сайта свадьбы (Next.js).
- E2E-сценарии на Playwright.

## 0.1.0 — 2026-12-08

- Подключены правила шаблона AI-агентов.
- Зафиксированы стек, архитектура и роли; заполнена документация проекта.
