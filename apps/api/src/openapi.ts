// Выгрузка OpenAPI в apps/api/openapi.json без запуска сервера: pnpm api:generate
import 'reflect-metadata';
import { writeFile } from 'node:fs/promises';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { createOpenApiDocument } from './openapi-document.js';

const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
const document = createOpenApiDocument(app);
await writeFile(
  new URL('../openapi.json', import.meta.url),
  `${JSON.stringify(document, null, 2)}\n`,
);
await app.close();
