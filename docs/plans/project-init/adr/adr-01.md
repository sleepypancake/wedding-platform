---
title: "ADR-01: Версии инструментов на старте"
date: 2026-12-08
status: accepted
tags:
  - wedding-platform
  - adr
  - versions
---

# ADR-01: Версии инструментов на старте

## Контекст
На 2026-12-08 «последние» версии из npm не все совместимы: `prisma@latest` —
это 8.0.0-rc, а TypeScript 7 не входит в peer-зависимости `@nestjs/swagger`.

## Решение
| Инструмент | Версия |
|---|---|
| Node.js | 24 LTS, не ниже 24.15 (требование NestJS CLI) |
| pnpm | 10.34 |
| TypeScript | 6 |
| NestJS / `@nestjs/swagger` | 12 |
| Zod | 4 (не ниже 4.2) |
| Prisma, `@prisma/client`, `@prisma/adapter-pg` | 7.10 |
| Next.js / React | 16.5 / 19.3 |
| Vite / Vitest / Playwright | 8 / 5 / 1.65 |

Версии фиксируются точно, lock-файл коммитится.

## Альтернативы
- Prisma 8 — ещё release candidate.
- TypeScript 7 — не поддерживается инструментами NestJS.
- `nestjs-zod` — не нужен: в NestJS 12 есть встроенная проверка по Standard
  Schema; к тому же пакет не заявляет поддержку NestJS 12.
- pnpm 12 — переход отдельной задачей; 10 уже установлен.

## Последствия
- Переход на Prisma 8 — отдельное решение после стабильного релиза.
