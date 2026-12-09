import { Injectable } from '@nestjs/common';
import {
  DISPLAY_MAX_SIDE,
  THUMB_MAX_SIDE,
  UPLOAD_MAX_BYTES,
  UPLOAD_MAX_PIXELS,
} from '@wedding/contracts';
import sharp from 'sharp';
import { Semaphore } from './semaphore.js';

// Одновременно обрабатывается не больше двух фото: картинка в памяти занимает десятки мегабайт
export const MAX_CONCURRENT_PROCESSING = 2;

export type ImageType = 'image/jpeg' | 'image/png' | 'image/webp';

export type ImageRejection = 'unsupported' | 'too-many-pixels' | 'too-large';

// Файл не принят: причина говорится человеку, содержимое файла в сообщение не попадает
export class ImageRejectedError extends Error {
  constructor(readonly reason: ImageRejection) {
    super(reason);
  }
}

export interface ProcessedImage {
  // тип определён по содержимому, а не по заявленному
  type: ImageType;
  thumb: Buffer;
  display: Buffer;
  // размеры обычного варианта после поворота по EXIF
  width: number;
  height: number;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Тип по первым байтам (ADR-02): заявленный тип и имя файла не учитываются
export function detectImageType(bytes: Buffer): ImageType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return 'image/png';
  if (
    bytes.length >= 12 &&
    bytes.toString('latin1', 0, 4) === 'RIFF' &&
    bytes.toString('latin1', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

// EXIF-ориентации 5–8 меняют ширину и высоту местами
const swapsSides = (orientation: number | undefined) =>
  orientation !== undefined && orientation >= 5 && orientation <= 8;

async function variant(bytes: Buffer, side: number, quality: number) {
  // rotate() без аргументов поворачивает по EXIF; метаданные в результат не попадают
  return sharp(bytes, { limitInputPixels: UPLOAD_MAX_PIXELS, failOn: 'error' })
    .rotate()
    .resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true })
    .webp({ quality })
    .toBuffer({ resolveWithObject: true });
}

@Injectable()
export class ImageProcessor {
  private readonly gate = new Semaphore(MAX_CONCURRENT_PROCESSING);

  // Проверка и два варианта WebP; оригинал вызывающий код хранит как есть
  process(bytes: Buffer): Promise<ProcessedImage> {
    return this.gate.run(() => this.convert(bytes));
  }

  private async convert(bytes: Buffer): Promise<ProcessedImage> {
    if (bytes.length > UPLOAD_MAX_BYTES) throw new ImageRejectedError('too-large');
    const type = detectImageType(bytes);
    if (!type) throw new ImageRejectedError('unsupported');

    try {
      // размеры читаются из заголовка: «бомба» отсекается до разбора пикселей
      const meta = await sharp(bytes, { failOn: 'error' }).metadata();
      const [width, height] = swapsSides(meta.orientation)
        ? [meta.height, meta.width]
        : [meta.width, meta.height];
      if (!width || !height) throw new ImageRejectedError('unsupported');
      if (width * height > UPLOAD_MAX_PIXELS) throw new ImageRejectedError('too-many-pixels');

      const display = await variant(bytes, DISPLAY_MAX_SIDE, 82);
      const thumb = await variant(bytes, THUMB_MAX_SIDE, 78);

      return {
        type,
        thumb: thumb.data,
        display: display.data,
        width: display.info.width,
        height: display.info.height,
      };
    } catch (error) {
      if (error instanceof ImageRejectedError) throw error;
      // повреждённый файл с верной сигнатурой; сообщение sharp в ответ не попадает
      throw new ImageRejectedError('unsupported');
    }
  }
}
