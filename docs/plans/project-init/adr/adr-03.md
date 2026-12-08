---
title: "ADR-03: Правки черновой схемы до первой миграции"
date: 2026-12-08
status: accepted
tags:
  - wedding-platform
  - adr
  - database
---

# ADR-03: Правки черновой схемы до первой миграции

## Контекст
Основа — `../schema-draft.prisma`. Исправить дешевле до первой миграции.

## Решение
1. Prisma 7: генератор `prisma-client` с `output`, адрес базы — в `prisma.config.ts`.
2. Все моменты времени — `@db.Timestamptz(3)`; `Guest.birthDate` — `@db.Date`.
3. Модель `Session` (`userId`, `tokenHash`, `expiresAt`, `createdAt`): серверные
   сессии админки с httpOnly-cookie.
4. Изоляция свадеб: `weddingId` в `InvitationMember`, `RSVP`,
   `RSVPGuestResponse`, `RSVPAnswer`, `GalleryAlbum`, `GalleryPhoto`;
   связи — составными внешними ключами `(id, weddingId)`.
5. Частичные уникальные индексы SQL-миграцией: основной домен, язык по
   умолчанию, ответы RSVP (с гостем и без).
6. Убрать дубли: `WeddingSettings.defaultLocale` (источник —
   `WebsiteLocale.isDefault`) и `WeddingWebsite.slug` (есть `Wedding.slug`).
7. `GalleryAlbum.visibility` по умолчанию `PRIVATE`.

## Альтернативы
- Проверять принадлежность свадьбе только в коде: одна пропущенная проверка
  смешает данные разных пар.

## Последствия
- В части таблиц `weddingId` дублируется ради ограничений.
