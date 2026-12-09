import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  weddingModuleKeySchema,
  type UpdateWeddingModuleRequest,
  type WeddingModule,
  type WeddingModuleKey,
} from '@wedding/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { lockWedding } from '../../shared/locks.js';

type Client = Prisma.TransactionClient | PrismaService;

export const parseModuleKey = (value: string): WeddingModuleKey => {
  const parsed = weddingModuleKeySchema.safeParse(value);
  if (!parsed.success) throw new NotFoundException();
  return parsed.data;
};

// albumId из настроек модуля: любое другое содержимое считается отсутствием выбора
function readAlbumId(config: unknown): string | null {
  const value = (config as { albumId?: unknown } | null)?.albumId;
  return typeof value === 'string' ? value : null;
}

export const galleryDisabled = () => new ConflictException('Галерея выключена');

// Модули свадьбы GALLERY и GUEST_UPLOADS (ADR-04). Нет записи — модуль выключен:
// включает его администратор платформы.
@Injectable()
export class GalleryModules {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async get(weddingId: string, key: WeddingModuleKey, client: Client = this.prisma) {
    const row = await client.weddingModule.findUnique({
      where: { weddingId_moduleKey: { weddingId, moduleKey: key } },
      select: { enabled: true, config: true },
    });

    return { moduleKey: key, enabled: row?.enabled ?? false, albumId: readAlbumId(row?.config) };
  }

  async view(weddingId: string, key: WeddingModuleKey): Promise<WeddingModule> {
    const { enabled, albumId } = await this.get(weddingId, key);
    return { moduleKey: key, enabled, config: key === 'GUEST_UPLOADS' ? { albumId } : {} };
  }

  async isEnabled(weddingId: string, key: WeddingModuleKey, client: Client = this.prisma) {
    return (await this.get(weddingId, key, client)).enabled;
  }

  // enabled меняет только администратор платформы (canToggle), настройки — пара (ADR-04)
  async update(
    weddingId: string,
    key: WeddingModuleKey,
    request: UpdateWeddingModuleRequest,
    canToggle: boolean,
  ): Promise<WeddingModule> {
    if (request.enabled !== undefined && !canToggle) {
      throw new ForbiddenException('Модуль включает администратор платформы');
    }
    if (request.config !== undefined && key !== 'GUEST_UPLOADS') {
      throw new BadRequestException('У этого модуля нет настроек');
    }

    await this.prisma.$transaction(async (tx) => {
      await lockWedding(tx, weddingId);
      const current = await this.get(weddingId, key, tx);
      let albumId = current.albumId;

      if (request.config && request.config.albumId !== undefined) {
        albumId = request.config.albumId;
        if (albumId !== null) {
          const album = await tx.galleryAlbum.findFirst({
            where: { id: albumId, weddingId },
            select: { id: true },
          });
          if (!album) throw new BadRequestException('Такого альбома нет в этой свадьбе');
        }
      }

      const enabled = request.enabled ?? current.enabled;
      const config: Prisma.InputJsonValue = key === 'GUEST_UPLOADS' ? { albumId } : {};
      await tx.weddingModule.upsert({
        where: { weddingId_moduleKey: { weddingId, moduleKey: key } },
        create: { weddingId, moduleKey: key, enabled, config },
        update: { enabled, config },
      });
    });

    return this.view(weddingId, key);
  }
}
