import { Body, Controller, Post, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AppModule } from '../src/app.module.js';
import { Public } from '../src/modules/auth/public.decorator.js';

const probeSchema = z.object({ name: z.string().min(1) });

@Public()
@Controller('probe')
class ProbeController {
  @Post()
  create(@Body({ schema: probeSchema }) body: z.infer<typeof probeSchema>) {
    return body;
  }
}

describe('Проверка входных данных по Zod-схеме', () => {
  let app: INestApplication;
  let url: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ProbeController],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.listen(0);
    url = `${await app.getUrl()}/probe`;
  });

  afterAll(async () => {
    await app.close();
  });

  const post = (body: unknown) =>
    fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('отклоняет некорректное тело запроса с кодом 400', async () => {
    const response = await post({ name: '' });

    expect(response.status).toBe(400);
  });

  it('пропускает корректное тело и отбрасывает лишние поля', async () => {
    const response = await post({ name: 'test-user', role: 'PLATFORM_ADMIN' });

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ name: 'test-user' });
  });
});
