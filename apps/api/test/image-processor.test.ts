import { crc32 } from 'node:zlib';
import { UPLOAD_MAX_BYTES } from '@wedding/contracts';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  detectImageType,
  ImageProcessor,
  ImageRejectedError,
} from '../src/infrastructure/images/image-processor.js';
import { Semaphore } from '../src/infrastructure/images/semaphore.js';

const processor = new ImageProcessor();

const solid = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 200, g: 30, b: 30 } } });

const jpeg = (width = 600, height = 400) => solid(width, height).jpeg().toBuffer();

// PNG с заголовком, который обещает огромную картинку, и без самих пикселей
function pngHeader(width: number, height: number): Buffer {
  const chunk = (name: string, data: Buffer) => {
    const type = Buffer.from(name);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([type, data])));
    return Buffer.concat([length, type, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // глубина цвета
  ihdr[9] = 2; // RGB

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', Buffer.alloc(0)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const rejection = async (bytes: Buffer) => {
  try {
    await processor.process(bytes);
  } catch (error) {
    if (error instanceof ImageRejectedError) return error.reason;
    throw error;
  }
  return null;
};

describe('тип по содержимому', () => {
  it('узнаёт JPEG, PNG и WebP по первым байтам', async () => {
    expect(detectImageType(await jpeg())).toBe('image/jpeg');
    expect(detectImageType(await solid(8, 8).png().toBuffer())).toBe('image/png');
    expect(detectImageType(await solid(8, 8).webp().toBuffer())).toBe('image/webp');
  });

  it.each([
    ['пустой файл', Buffer.alloc(0)],
    ['PDF', Buffer.from('%PDF-1.7 test')],
    ['GIF', Buffer.from('GIF89a\u0001\u0000\u0001\u0000')],
    ['SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')],
    ['HTML', Buffer.from('<html><script>alert(1)</script></html>')],
    ['RIFF не WebP', Buffer.from('RIFF\u0000\u0000\u0000\u0000WAVEfmt ')],
    ['обрезанная сигнатура PNG', Buffer.from([0x89, 0x50, 0x4e, 0x47])],
  ])('не принимает: %s', (_name, bytes) => {
    expect(detectImageType(bytes)).toBeNull();
  });
});

describe('ImageProcessor', () => {
  it('делает миниатюру и обычный размер по длинной стороне', async () => {
    const result = await processor.process(await jpeg(3000, 2000));

    expect(result.type).toBe('image/jpeg');
    expect(result.width).toBe(2000);
    expect(result.height).toBe(1333);
    const thumb = await sharp(result.thumb).metadata();
    expect(thumb).toMatchObject({ format: 'webp', width: 480, height: 320 });
    const display = await sharp(result.display).metadata();
    expect(display).toMatchObject({ format: 'webp', width: 2000, height: 1333 });
  });

  it('не увеличивает маленькие картинки', async () => {
    const result = await processor.process(await jpeg(300, 200));

    expect([result.width, result.height]).toEqual([300, 200]);
    expect(await sharp(result.thumb).metadata()).toMatchObject({ width: 300, height: 200 });
  });

  it.each([
    ['PNG', () => solid(900, 600).png().toBuffer(), 'image/png'],
    ['WebP', () => solid(900, 600).webp().toBuffer(), 'image/webp'],
  ])('принимает %s', async (_name, make, type) => {
    const result = await processor.process(await make());

    expect(result.type).toBe(type);
    expect([result.width, result.height]).toEqual([900, 600]);
  });

  it('сохраняет прозрачность PNG', async () => {
    const png = await sharp({
      create: { width: 50, height: 50, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .png()
      .toBuffer();

    const result = await processor.process(png);

    expect((await sharp(result.display).metadata()).hasAlpha).toBe(true);
  });

  it('поворачивает по EXIF: размеры и пиксели соответствуют повёрнутому виду', async () => {
    // 300×200 с ориентацией 6 показывается как 200×300
    const rotated = await solid(300, 200).jpeg().withMetadata({ orientation: 6 }).toBuffer();

    const result = await processor.process(rotated);

    expect([result.width, result.height]).toEqual([200, 300]);
    const display = await sharp(result.display).metadata();
    expect([display.width, display.height]).toEqual([200, 300]);
    // повторный поворот не нужен: ориентации в результате нет
    expect(display.orientation ?? 1).toBe(1);
  });

  it('метаданные (GPS, камера) не попадают в варианты для гостей', async () => {
    const withGps = await solid(600, 400)
      .jpeg()
      .withExif({
        IFD0: { Make: 'TestCamera' },
        IFD3: {
          GPSLatitudeRef: 'N',
          GPSLatitude: '40/1 10/1 0/1',
          GPSLongitudeRef: 'E',
          GPSLongitude: '44/1 30/1 0/1',
        },
      })
      .toBuffer();
    // в исходном файле метаданные есть
    expect((await sharp(withGps).metadata()).exif?.toString('latin1')).toContain('TestCamera');

    const result = await processor.process(withGps);

    for (const file of [result.thumb, result.display]) {
      const meta = await sharp(file).metadata();
      expect(meta.exif).toBeUndefined();
      expect(meta.icc).toBeUndefined();
      expect(file.toString('latin1')).not.toContain('TestCamera');
      expect(file.toString('latin1')).not.toContain('GPS');
    }
  });

  it('подменённый тип: файл не-картинка отклоняется независимо от имени', async () => {
    expect(await rejection(Buffer.from('%PDF-1.7 not a photo'))).toBe('unsupported');
    expect(await rejection(Buffer.from('<?php echo 1;'))).toBe('unsupported');
  });

  it('повреждённый файл с верной сигнатурой отклоняется, а не падает', async () => {
    const broken = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7)]);

    expect(await rejection(broken)).toBe('unsupported');
  });

  it('«бомба»: огромное число пикселей отклоняется по заголовку, до разбора', async () => {
    // 10000×10000 = 100 млн пикселей, пикселей в файле нет
    expect(await rejection(pngHeader(10_000, 10_000))).toBe('too-many-pixels');
    // 7100×7100 ≈ 50,4 млн — чуть выше предела
    expect(await rejection(pngHeader(7100, 7100))).toBe('too-many-pixels');
  });

  it('файл больше предела размера отклоняется до обработки', async () => {
    const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(UPLOAD_MAX_BYTES)]);

    expect(await rejection(big)).toBe('too-large');
  });
});

describe('Semaphore', () => {
  it('держит одновременно не больше заданного числа задач и не теряет ни одной', async () => {
    const gate = new Semaphore(2);
    let running = 0;
    let peak = 0;
    const done: number[] = [];

    await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        gate.run(async () => {
          running += 1;
          peak = Math.max(peak, running);
          await new Promise((resolve) => setTimeout(resolve, 5));
          running -= 1;
          done.push(index);
        }),
      ),
    );

    expect(peak).toBe(2);
    expect(done).toHaveLength(8);
  });

  it('ошибка задачи освобождает место', async () => {
    const gate = new Semaphore(1);

    await expect(
      gate.run(async () => {
        throw new Error('test failure');
      }),
    ).rejects.toThrow('test failure');

    expect(await gate.run(async () => 'ok')).toBe('ok');
  });

  it('ограничивает и обработку фото', async () => {
    const bytes = await jpeg(1200, 800);
    const results = await Promise.all(Array.from({ length: 6 }, () => processor.process(bytes)));

    expect(results.every((result) => result.width === 1200)).toBe(true);
  });
});
