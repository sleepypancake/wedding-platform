import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { DatabaseModule } from './infrastructure/database/database.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { ConfigModule } from './shared/config.module.js';

@Module({
  imports: [ConfigModule, DatabaseModule, HealthModule],
  providers: [
    // проверяет параметры, у которых указана Zod-схема: @Body({ schema })
    { provide: APP_PIPE, useValue: new StandardSchemaValidationPipe() },
  ],
})
export class AppModule {}
