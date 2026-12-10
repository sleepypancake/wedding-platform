import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  MEDIA_BYTES_PER_WEDDING_LIMIT,
  PHOTOS_PER_WEDDING_LIMIT,
  UPLOAD_MAX_BYTES,
  type ModerationStatus,
} from '@wedding/contracts';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { ImageProcessor, ImageRejectedError } from '../../infrastructure/images/image-processor.js';
import {
  FILE_STORAGE,
  MEDIA_VARIANTS,
  variantKey,
  type FileStorage,
} from '../../infrastructure/storage/file-storage.js';
import { lockWedding } from '../../shared/locks.js';
import { photoSelect, type PhotoRow } from './photo-rows.js';

const REJECTION_MESSAGES = {
  unsupported: 'Это не фото: принимаются JPEG, PNG и WebP',
  'too-many-pixels': 'Слишком большое фото: не больше 50 мегапикселей',
  'too-large': `Файл больше ${UPLOAD_MAX_BYTES / 1024 ** 2} МиБ`,
} as const;

export interface IngestInput {
  weddingId: string;
  albumId: string;
  bytes: Buffer;
  status: ModerationStatus;
  // приглашение гостя, приславшего фото; у фото пары — null
  invitationId: string | null;
  // дополнительные пределы под блокировкой свадьбы (у гостей — свои, ADR-04)
  checkLimits?: (tx: Prisma.TransactionClient) => Promise<void>;
}

// Загрузка фото целиком (ADR-02, ADR-05): проверка и обработка, файлы в хранилище, затем
// запись в базе в одной транзакции. Не вышла запись — файлы удаляются.
@Injectable()
export class PhotoIngest {
  private readonly logger = new Logger(PhotoIngest.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    @Inject(ImageProcessor) private readonly images: ImageProcessor,
  ) {}

  async ingest(input: IngestInput): Promise<PhotoRow> {
    return this.ingestAsset(input.weddingId, input.bytes, async (tx, assetId) => {
      const album = await tx.galleryAlbum.findFirst({
        where: { id: input.albumId, weddingId: input.weddingId },
        select: { id: true },
      });
      if (!album) throw new NotFoundException('Альбома нет в этой свадьбе');
      const count = await tx.galleryPhoto.count({ where: { weddingId: input.weddingId } });
      if (count >= PHOTOS_PER_WEDDING_LIMIT) {
        throw new ConflictException(
          `Достигнут предел: ${PHOTOS_PER_WEDDING_LIMIT} фото на свадьбу`,
        );
      }
      await input.checkLimits?.(tx);

      return tx.galleryPhoto.create({
        data: {
          weddingId: input.weddingId,
          albumId: input.albumId,
          mediaAssetId: assetId,
          moderationStatus: input.status,
          uploadedByInvitationId: input.invitationId,
        },
        select: photoSelect,
      });
    });
  }

  // Файл фото без привязки к галерее: обработка, хранилище и запись MediaAsset. `attach` под
  // блокировкой свадьбы проверяет свои пределы и создаёт свою запись; общий объём свадьбы
  // проверяется здесь (ADR-05 галереи, ADR-07 плана site-content).
  async ingestAsset<T>(
    weddingId: string,
    bytes: Buffer,
    attach: (
      tx: Prisma.TransactionClient,
      assetId: string,
      image: { width: number; height: number },
    ) => Promise<T>,
  ): Promise<T> {
    const image = await this.process(bytes);
    const assetId = randomUUID();
    const files = [
      ['thumb', image.thumb, 'image/webp'],
      ['display', image.display, 'image/webp'],
      ['original', bytes, image.type],
    ] as const;

    // ждём все записи, даже если одна уже не удалась: иначе уборка пройдёт раньше недописанных файлов
    const written = await Promise.allSettled(
      files.map(([variant, body, type]) =>
        this.storage.put(variantKey(weddingId, assetId, variant), body, type),
      ),
    );
    const failed = written.find((result) => result.status === 'rejected');
    if (failed) {
      await this.removeFiles(weddingId, assetId);
      throw failed.reason;
    }

    const sizeBytes = files.reduce((sum, [, body]) => sum + body.length, 0);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await lockWedding(tx, weddingId);
        await this.checkWeddingBytes(tx, weddingId, sizeBytes);

        await tx.mediaAsset.create({
          data: {
            id: assetId,
            weddingId,
            // основа ключей файлов; к ней добавляется название варианта
            storageKey: `weddings/${weddingId}/${assetId}`,
            mimeType: image.type,
            sizeBytes,
            width: image.width,
            height: image.height,
          },
          select: { id: true },
        });

        return attach(tx, assetId, { width: image.width, height: image.height });
      });
    } catch (error) {
      await this.removeFiles(weddingId, assetId);
      throw error;
    }
  }

  // Удаление файлов после того, как запись в базе уже убрана. Сбой не ломает ответ: остаток
  // найдёт команда media:cleanup (ADR-05).
  async removeFiles(weddingId: string, assetId: string): Promise<void> {
    await Promise.all(
      MEDIA_VARIANTS.map(async (variant) => {
        try {
          await this.storage.delete(variantKey(weddingId, assetId, variant));
        } catch {
          this.logger.warn(`Не удалось удалить файл ${variant} фото ${assetId}`);
        }
      }),
    );
  }

  private async process(bytes: Buffer) {
    if (bytes.length === 0) throw new UnprocessableEntityException(REJECTION_MESSAGES.unsupported);
    try {
      return await this.images.process(bytes);
    } catch (error) {
      if (error instanceof ImageRejectedError) {
        throw new UnprocessableEntityException(REJECTION_MESSAGES[error.reason]);
      }
      throw error;
    }
  }

  // Предел места на свадьбу: галерея и фото наполнения сайта вместе (ADR-05)
  private async checkWeddingBytes(
    tx: Prisma.TransactionClient,
    weddingId: string,
    addedBytes: number,
  ): Promise<void> {
    const { _sum } = await tx.mediaAsset.aggregate({
      where: { weddingId },
      _sum: { sizeBytes: true },
    });
    if (Number(_sum.sizeBytes ?? 0) + addedBytes > MEDIA_BYTES_PER_WEDDING_LIMIT) {
      throw new ConflictException('Достигнут предел места для фото на свадьбу');
    }
  }
}
