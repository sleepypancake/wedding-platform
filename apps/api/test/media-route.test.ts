import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  FILE_STORAGE,
  variantKey,
  type FileStorage,
} from '../src/infrastructure/storage/file-storage.js';
import { keyBytes, sign, toEpochSeconds } from '../src/infrastructure/storage/media-signature.js';
import { startTestApp } from './helpers/test-app.js';
import { TEST_MEDIA_URL_KEY } from './test-key.js';

type TestApp = Awaited<ReturnType<typeof startTestApp>>;

let ctx: TestApp;
let storage: FileStorage;
const wedding = randomUUID();
const asset = randomUUID();
const inOneMinute = () => new Date(Date.now() + 60_000);

beforeAll(async () => {
  ctx = await startTestApp();
  storage = ctx.app.get<FileStorage>(FILE_STORAGE);
  for (const variant of ['thumb', 'display', 'original'] as const) {
    await storage.put(variantKey(wedding, asset, variant), Buffer.from(`test-${variant}`), 'x/y');
  }
});

afterAll(async () => {
  for (const variant of ['thumb', 'display', 'original'] as const) {
    await storage.delete(variantKey(wedding, asset, variant));
  }
  await ctx.app.close();
});

const get = (path: string) => fetch(`${ctx.url}${path}`);

describe('GET /media — файлы по подписанным ссылкам', () => {
  it('отдаёт файл по верной ссылке без входа в систему', async () => {
    const url = await storage.readUrl(variantKey(wedding, asset, 'thumb'), inOneMinute());

    const response = await get(url);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/webp');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await response.text()).toBe('test-thumb');
  });

  it('отдаёт и обычный размер', async () => {
    const url = await storage.readUrl(variantKey(wedding, asset, 'display'), inOneMinute());

    expect(await (await get(url)).text()).toBe('test-display');
  });

  it('оригинал не отдаётся даже с верной подписью', async () => {
    const url = await storage.readUrl(variantKey(wedding, asset, 'original'), inOneMinute());

    expect((await get(url)).status).toBe(404);
  });

  it('без подписи, с чужой подписью и после срока — одинаковый 404', async () => {
    const key = variantKey(wedding, asset, 'thumb');
    const path = `/media/${key}`;
    const exp = toEpochSeconds(inOneMinute());
    const past = toEpochSeconds(new Date(Date.now() - 1000));
    const urlKey = keyBytes(TEST_MEDIA_URL_KEY);

    const statuses = await Promise.all([
      get(path),
      get(`${path}?exp=${exp}`),
      get(`${path}?exp=${exp}&sig=forged`),
      get(`${path}?exp=${exp + 600}&sig=${sign(urlKey, 'media', `${key}:${exp}`)}`),
      get(`${path}?exp=${past}&sig=${sign(urlKey, 'media', `${key}:${past}`)}`),
      get(`${path}?exp=${exp}&sig=${sign(urlKey, 'album', `${key}:${exp}`)}`),
    ]);

    expect(statuses.map((response) => response.status)).toEqual([404, 404, 404, 404, 404, 404]);
  });

  it('несуществующий файл и посторонние пути — 404', async () => {
    const missing = variantKey(wedding, randomUUID(), 'thumb');
    const url = await storage.readUrl(missing, inOneMinute());

    expect((await get(url)).status).toBe(404);
    expect((await get('/media/')).status).toBe(404);
    expect((await get('/media/../package.json')).status).toBe(404);
    expect((await get('/media/%2e%2e/%2e%2e/etc/passwd')).status).toBe(404);
  });
});
