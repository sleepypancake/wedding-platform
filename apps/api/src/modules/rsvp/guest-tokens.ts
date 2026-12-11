import { Inject, Injectable } from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';
import { SITE_WEDDING_HEADER } from '@wedding/contracts';
import { z } from 'zod';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { hashToken } from '../../shared/secret-token.js';
import { bearerToken } from './guest-token.js';

const idSchema = z.guid();

// описание заголовка свадьбы адреса для OpenAPI
export const siteWeddingHeader = ApiHeader({
  name: SITE_WEDDING_HEADER,
  description: 'Свадьба адреса, на котором гость открыл ссылку: токен другой свадьбы не подходит',
  required: false,
});

// Токен гостя с учётом адреса сайта (ADR-02 плана site-domains). Сервер сайта передаёт в
// заголовке SITE_WEDDING_HEADER свадьбу адреса, на котором гость открыл ссылку: токен другой
// свадьбы получает тот же ответ, что неверная ссылка, — семья не увидит свой ответ в оформлении
// чужого сайта. Без заголовка (демо-сайт на WEDDING_ID, старый сервер сайта) свадьба не сверяется.
@Injectable()
export class GuestTokens {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  // null — токена нет, он не того вида или ведёт в другую свадьбу
  async token(
    authorization: string | undefined,
    siteWedding: string | undefined,
  ): Promise<string | null> {
    const token = bearerToken(authorization);
    if (!token) return null;
    if (siteWedding === undefined) return token;

    const parsed = idSchema.safeParse(siteWedding);
    if (!parsed.success) return null;
    // свадьба приглашения не меняется: проверка до основной работы не устаревает
    const found = await this.prisma.invitation.count({
      where: { tokenHash: hashToken(token), weddingId: parsed.data.toLowerCase() },
    });
    return found > 0 ? token : null;
  }
}
