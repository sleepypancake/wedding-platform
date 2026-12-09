import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import type { AppConfig } from './shared/config.js';
import { APP_CONFIG } from './shared/config.module.js';
import { configureApp } from './shared/configure-app.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule);
configureApp(app);
app.enableShutdownHooks();
await app.listen(app.get<AppConfig>(APP_CONFIG).PORT);
