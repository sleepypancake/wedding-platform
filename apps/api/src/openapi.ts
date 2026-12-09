// Выгрузка OpenAPI в apps/api/openapi.json без запуска сервера: pnpm api:generate
import 'reflect-metadata';
import { writeFile } from 'node:fs/promises';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { createOpenApiDocument } from './openapi-document.js';
import { DEV_INVITATION_TOKEN_KEY, DEV_MEDIA_URL_KEY } from './shared/config.js';

// Документ строится без запуска сервера, настоящий ключ для него не нужен
process.env.INVITATION_TOKEN_KEY ||= DEV_INVITATION_TOKEN_KEY;
process.env.MEDIA_URL_KEY ||= DEV_MEDIA_URL_KEY;
process.env.COOKIE_SECURE ||= 'false';

const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
const document = createOpenApiDocument(app);
await writeFile(
  new URL('../openapi.json', import.meta.url),
  `${JSON.stringify(document, null, 2)}\n`,
);
await app.close();
