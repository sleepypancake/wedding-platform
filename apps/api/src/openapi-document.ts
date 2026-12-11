import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';

export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const options = new DocumentBuilder()
    .setTitle('Wedding Platform API')
    .setVersion('0.13.0')
    .build();

  return SwaggerModule.createDocument(app, options);
}
