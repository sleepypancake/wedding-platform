import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { GetObjectCommand } from '@aws-sdk/client-s3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  assetPrefix,
  isValidKey,
  variantKey,
  type FileStorage,
} from '../src/infrastructure/storage/file-storage.js';
import { LocalStorage, verifyMediaUrl } from '../src/infrastructure/storage/local-storage.js';
import { keyBytes, sign, toEpochSeconds } from '../src/infrastructure/storage/media-signature.js';
import { S3Storage, type S3Like } from '../src/infrastructure/storage/s3-storage.js';
import { TEST_MEDIA_URL_KEY } from './test-key.js';

const URL_KEY = keyBytes(TEST_MEDIA_URL_KEY);

// Клиент-замена: хранит файлы в памяти и отвечает так же, как S3
function fakeS3(): { client: S3Like; objects: Map<string, { body: Buffer; modifiedAt: Date }> } {
  const objects = new Map<string, { body: Buffer; modifiedAt: Date }>();
  const client = {
    async send(command: { constructor: { name: string }; input: Record<string, unknown> }) {
      const { input } = command;
      const key = input.Key as string;

      switch (command.constructor.name) {
        case 'PutObjectCommand':
          objects.set(key, { body: input.Body as Buffer, modifiedAt: new Date() });
          return {};
        case 'GetObjectCommand': {
          const object = objects.get(key);
          if (!object) throw Object.assign(new Error('no such key'), { name: 'NoSuchKey' });
          return { Body: { transformToByteArray: async () => new Uint8Array(object.body) } };
        }
        case 'DeleteObjectCommand':
          objects.delete(key);
          return {};
        case 'ListObjectsV2Command': {
          const prefix = input.Prefix as string;
          const all = [...objects.entries()]
            .filter(([name]) => name.startsWith(prefix))
            .sort(([a], [b]) => a.localeCompare(b));
          // по две записи на страницу: проверяем разбор страниц
          const start = input.ContinuationToken ? Number(input.ContinuationToken) : 0;
          const page = all.slice(start, start + 2);
          const more = start + 2 < all.length;
          return {
            Contents: page.map(([name, { body, modifiedAt }]) => ({
              Key: name,
              Size: body.length,
              LastModified: modifiedAt,
            })),
            IsTruncated: more,
            NextContinuationToken: more ? String(start + 2) : undefined,
          };
        }
        default:
          throw new Error(`Неожиданная команда ${command.constructor.name}`);
      }
    },
  } as unknown as S3Like;

  return { client, objects };
}

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'wedding-storage-test-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const drivers: [string, () => FileStorage][] = [
  ['local', () => new LocalStorage(dir, URL_KEY)],
  [
    's3',
    () =>
      new S3Storage(
        fakeS3().client,
        'test-bucket',
        async (command: GetObjectCommand) => `https://s3.example.test/${command.input.Key}`,
      ),
  ],
];

describe.each(drivers)('хранилище: общий набор, драйвер %s', (_name, create) => {
  const wedding = randomUUID();
  const asset = randomUUID();
  const key = variantKey(wedding, asset, 'thumb');

  it('возвращает то, что положили', async () => {
    const storage = create();

    await storage.put(key, Buffer.from('test-bytes'), 'image/webp');

    expect((await storage.get(key))?.toString()).toBe('test-bytes');
  });

  it('повторная запись заменяет файл', async () => {
    const storage = create();

    await storage.put(key, Buffer.from('first'), 'image/webp');
    await storage.put(key, Buffer.from('second'), 'image/webp');

    expect((await storage.get(key))?.toString()).toBe('second');
  });

  it('отсутствующий файл — null', async () => {
    expect(await create().get(variantKey(wedding, randomUUID(), 'display'))).toBeNull();
  });

  it('удаление убирает файл, а повторное удаление не ошибка', async () => {
    const storage = create();
    await storage.put(key, Buffer.from('x'), 'image/webp');

    await storage.delete(key);
    await storage.delete(key);

    expect(await storage.get(key)).toBeNull();
  });

  it('список видит файлы под префиксом и только их', async () => {
    const storage = create();
    const other = randomUUID();
    for (const variant of ['thumb', 'display', 'original'] as const) {
      await storage.put(variantKey(wedding, asset, variant), Buffer.from(variant), 'x/y');
    }
    await storage.put(variantKey(wedding, other, 'thumb'), Buffer.from('other'), 'x/y');
    await storage.put(variantKey(randomUUID(), randomUUID(), 'thumb'), Buffer.from('a'), 'x/y');

    const own = await storage.list(assetPrefix(wedding, asset));
    const whole = await storage.list(`weddings/${wedding}`);

    expect(own.map((item) => item.key)).toEqual([
      variantKey(wedding, asset, 'display'),
      variantKey(wedding, asset, 'original'),
      variantKey(wedding, asset, 'thumb'),
    ]);
    expect(own.map((item) => item.size)).toEqual([7, 8, 5]);
    expect(own[0]?.modifiedAt).toBeInstanceOf(Date);
    expect(whole).toHaveLength(4);
  });

  it('список пустого префикса пуст', async () => {
    expect(await create().list(`weddings/${randomUUID()}`)).toEqual([]);
  });

  it('префикс совпадает по границе каталога, а не по началу имени', async () => {
    const storage = create();
    await storage.put('weddings/abc/one/thumb', Buffer.from('1'), 'x/y');
    await storage.put('weddings/abcd/one/thumb', Buffer.from('2'), 'x/y');

    expect((await storage.list('weddings/abc')).map((item) => item.key)).toEqual([
      'weddings/abc/one/thumb',
    ]);
  });

  it.each([
    '../outside',
    'weddings/../../outside',
    '/etc/passwd',
    'weddings//double',
    'weddings/./dot',
    '.hidden/file',
    'weddings/a b/file',
    '',
  ])('ключ «%s» не принимается ни одной операцией', async (bad) => {
    const storage = create();

    expect(isValidKey(bad)).toBe(false);
    await expect(storage.put(bad, Buffer.from('x'), 'x/y')).rejects.toThrow();
    await expect(storage.get(bad)).rejects.toThrow();
    await expect(storage.delete(bad)).rejects.toThrow();
    await expect(storage.readUrl(bad, new Date(Date.now() + 1000))).rejects.toThrow();
  });
});

describe('драйвер local', () => {
  it('создаёт папки сам и не оставляет временных файлов', async () => {
    const storage = new LocalStorage(join(dir, 'new', 'root'), URL_KEY);

    await storage.put('weddings/a/b/thumb', Buffer.from('x'));

    expect((await storage.list('weddings')).map((item) => item.key)).toEqual([
      'weddings/a/b/thumb',
    ]);
  });

  it('не выходит за пределы папки: файл рядом с ней недоступен', async () => {
    const root = join(dir, 'root');
    await mkdir(root);
    await writeFile(join(dir, 'secret.txt'), 'test-secret');
    const storage = new LocalStorage(root, URL_KEY);

    await expect(storage.get('../secret.txt')).rejects.toThrow();
    await expect(storage.get('weddings/../../secret.txt')).rejects.toThrow();
  });

  it('удаление убирает пустую папку фото', async () => {
    const storage = new LocalStorage(dir, URL_KEY);
    await storage.put('weddings/a/b/thumb', Buffer.from('x'));

    await storage.delete('weddings/a/b/thumb');

    expect(await storage.list('weddings')).toEqual([]);
  });

  it('ссылка на чтение подписана и ограничена по сроку', async () => {
    const storage = new LocalStorage(dir, URL_KEY);
    const expiresAt = new Date(Date.now() + 60_000);

    const url = new URL(
      await storage.readUrl('weddings/a/b/thumb', expiresAt),
      'http://api.example.test',
    );

    expect(url.pathname).toBe('/media/weddings/a/b/thumb');
    expect(url.searchParams.get('exp')).toBe(String(toEpochSeconds(expiresAt)));
    expect(
      verifyMediaUrl(
        URL_KEY,
        'weddings/a/b/thumb',
        url.searchParams.get('exp')!,
        url.searchParams.get('sig')!,
      ),
    ).toBe(true);
  });
});

describe('подпись ссылок на файлы', () => {
  const key = 'weddings/a/b/thumb';
  const expires = String(toEpochSeconds(new Date(Date.now() + 60_000)));
  const signature = sign(URL_KEY, 'media', `${key}:${expires}`);

  it('верная подпись принимается', () => {
    expect(verifyMediaUrl(URL_KEY, key, expires, signature)).toBe(true);
  });

  it('подделанная подпись не принимается', () => {
    expect(verifyMediaUrl(URL_KEY, key, expires, `${signature.slice(0, -2)}AA`)).toBe(false);
    expect(verifyMediaUrl(URL_KEY, key, expires, 'x')).toBe(false);
    expect(verifyMediaUrl(URL_KEY, key, expires, '')).toBe(false);
  });

  it('подпись не переносится на другой файл или другой срок', () => {
    expect(verifyMediaUrl(URL_KEY, 'weddings/a/b/display', expires, signature)).toBe(false);
    expect(verifyMediaUrl(URL_KEY, key, String(Number(expires) + 3600), signature)).toBe(false);
  });

  it('просроченная ссылка не принимается', () => {
    const past = String(toEpochSeconds(new Date(Date.now() - 1000)));
    const old = sign(URL_KEY, 'media', `${key}:${past}`);

    expect(verifyMediaUrl(URL_KEY, key, past, old)).toBe(false);
  });

  it('подпись другого назначения не подходит', () => {
    const album = sign(URL_KEY, 'album', `${key}:${expires}`);

    expect(verifyMediaUrl(URL_KEY, key, expires, album)).toBe(false);
  });

  it('подпись другим ключом не принимается', () => {
    const other = keyBytes('b3RoZXItdGVzdC1rZXktMDEyMzQ1Njc4OWFiY2RlZg==');

    expect(verifyMediaUrl(other, key, expires, signature)).toBe(false);
  });

  it('срок только из цифр', () => {
    for (const bad of ['1e12', '-1', ' 9999999999', '0x10', '']) {
      expect(verifyMediaUrl(URL_KEY, key, bad, signature)).toBe(false);
    }
  });
});

describe('драйвер s3', () => {
  it('выдаёт подписанную ссылку провайдера на 15 минут', async () => {
    const storage = S3Storage.create({
      endpoint: 'https://s3.example.test',
      bucket: 'test-bucket',
      accessKeyId: 'test-api-key',
      secretAccessKey: 'test-secret-value',
      region: 'auto',
    });

    const url = new URL(
      await storage.readUrl('weddings/a/b/thumb', new Date(Date.now() + 15 * 60 * 1000)),
    );

    expect(url.origin).toBe('https://s3.example.test');
    expect(url.pathname).toBe('/test-bucket/weddings/a/b/thumb');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('900');
    expect(url.searchParams.get('X-Amz-Signature')).toBeTruthy();
    // секретный ключ в ссылку не попадает
    expect(url.href).not.toContain('test-secret-value');
  });

  it('читает все страницы списка', async () => {
    const { client } = fakeS3();
    const storage = new S3Storage(client, 'test-bucket', async () => 'x');
    for (const name of ['a', 'b', 'c', 'd', 'e']) {
      await storage.put(`weddings/w/${name}/thumb`, Buffer.from(name), 'x/y');
    }

    expect(await storage.list('weddings/w')).toHaveLength(5);
  });

  it('ошибку, отличную от «нет файла», не скрывает', async () => {
    const client = {
      send: async () => {
        throw Object.assign(new Error('access denied'), { name: 'AccessDenied' });
      },
    } as unknown as S3Like;
    const storage = new S3Storage(client, 'test-bucket', async () => 'x');

    await expect(storage.get('weddings/a/b/thumb')).rejects.toThrow('access denied');
  });
});
