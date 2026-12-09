import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { runCommand } from '../src/cli/run-command.js';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import { variantKey } from '../src/infrastructure/storage/file-storage.js';
import { LocalStorage } from '../src/infrastructure/storage/local-storage.js';
import { cleanupMedia, ORPHAN_MIN_AGE_MS } from '../src/modules/gallery/media-cleanup.js';
import { testDatabaseUrl } from './db/test-database-url.js';

const prisma = new PrismaService({ DATABASE_URL: testDatabaseUrl() });
let dir: string;
let storage: LocalStorage;
let weddingId: string;

beforeAll(async () => {
  weddingId = (
    await prisma.wedding.create({ data: { name: 'Test wedding', slug: `test-${randomUUID()}` } })
  ).id;
});

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'wedding-cleanup-test-'));
  storage = new LocalStorage(dir, null);
  await prisma.mediaAsset.deleteMany({ where: { weddingId } });
});

afterAll(async () => {
  await prisma.wedding.deleteMany({ where: { id: weddingId } });
  await prisma.$disconnect();
  await rm(dir, { recursive: true, force: true });
});

async function putAsset(
  id: string,
  variants: ('thumb' | 'display' | 'original')[] = ['thumb', 'display', 'original'],
) {
  for (const variant of variants) {
    await storage.put(variantKey(weddingId, id, variant), Buffer.from(variant));
  }
}

// База общая с другими тестами: записи чужих свадеб в отчёте не рассматриваются
async function ours(options: { apply: boolean }) {
  const report = await cleanupMedia({ prisma, storage, ...options });

  return { ...report, missing: report.missing.filter((item) => item.weddingId === weddingId) };
}

const record = (id: string) =>
  prisma.mediaAsset.create({
    data: {
      id,
      weddingId,
      storageKey: `weddings/${weddingId}/${id}`,
      mimeType: 'image/jpeg',
      sizeBytes: 1,
      width: 1,
      height: 1,
    },
  });

async function age(id: string, ms: number) {
  const past = new Date(Date.now() - ms);
  for (const variant of ['thumb', 'display', 'original'] as const) {
    await utimes(join(dir, variantKey(weddingId, id, variant)), past, past);
  }
}

describe('media:cleanup', () => {
  it('целая запись с тремя файлами — порядок, отчёт пуст', async () => {
    const id = randomUUID();
    await record(id);
    await putAsset(id);

    const report = await ours({ apply: true });

    expect(report).toMatchObject({ orphans: [], missing: [], deletedFiles: 0, unknown: [] });
  });

  it('без --apply показывает осиротевшие файлы и ничего не удаляет', async () => {
    const id = randomUUID();
    await putAsset(id);
    await age(id, ORPHAN_MIN_AGE_MS + 1000);

    const report = await cleanupMedia({ prisma, storage, apply: false });

    expect(report.orphans).toEqual([
      { prefix: `weddings/${weddingId}/${id}`, files: 3, old: true },
    ]);
    expect(report.deletedFiles).toBe(0);
    expect(await storage.list('weddings')).toHaveLength(3);
  });

  it('с --apply удаляет файлы без записи старше суток', async () => {
    const id = randomUUID();
    await putAsset(id);
    await age(id, ORPHAN_MIN_AGE_MS + 1000);

    const report = await cleanupMedia({ prisma, storage, apply: true });

    expect(report.deletedFiles).toBe(3);
    expect(await storage.list('weddings')).toEqual([]);
  });

  it('свежие файлы без записи не трогает: загрузка могла быть в пути', async () => {
    const id = randomUUID();
    await putAsset(id);

    const report = await cleanupMedia({ prisma, storage, apply: true });

    expect(report.orphans).toEqual([
      { prefix: `weddings/${weddingId}/${id}`, files: 3, old: false },
    ]);
    expect(report.deletedFiles).toBe(0);
    expect(await storage.list('weddings')).toHaveLength(3);
  });

  it('файлы существующих записей не удаляются, даже старые', async () => {
    const id = randomUUID();
    await record(id);
    await putAsset(id);
    await age(id, ORPHAN_MIN_AGE_MS * 10);

    const report = await cleanupMedia({ prisma, storage, apply: true });

    expect(report.deletedFiles).toBe(0);
    expect(await storage.list('weddings')).toHaveLength(3);
  });

  it('находит записи, у которых нет части файлов, и ничего с ними не делает', async () => {
    const id = randomUUID();
    await record(id);
    await putAsset(id, ['thumb']);
    const none = randomUUID();
    await record(none);

    const report = await ours({ apply: true });

    expect(report.missing).toEqual(
      expect.arrayContaining([
        { assetId: id, weddingId, variants: ['display', 'original'] },
        { assetId: none, weddingId, variants: ['thumb', 'display', 'original'] },
      ]),
    );
    expect(await prisma.mediaAsset.count({ where: { weddingId } })).toBe(2);
  });

  it('файлы с незнакомым ключом только называет', async () => {
    await storage.put('weddings/stray-file', Buffer.from('x'));

    const report = await cleanupMedia({ prisma, storage, apply: true });

    expect(report.unknown).toEqual(['weddings/stray-file']);
    expect(await storage.list('weddings')).toHaveLength(1);
  });

  it('команда: по умолчанию отчёт, с --apply удаление', async () => {
    const id = randomUUID();
    await putAsset(id);
    await age(id, ORPHAN_MIN_AGE_MS + 1000);
    const run = (args: string[]) =>
      runCommand(args, {
        prisma,
        readPassword: () => Promise.reject(new Error('no')),
        storage: () => storage,
      });

    const dry = await run(['media:cleanup']);
    expect(dry).toContain('Файлов без записи: 1 (старше суток: 1)');
    expect(dry).toContain('--apply');
    expect(await storage.list('weddings')).toHaveLength(3);

    const applied = await run(['media:cleanup', '--apply']);
    expect(applied).toContain('Удалено файлов: 3');
    expect(await storage.list('weddings')).toEqual([]);
  });

  it('команда не запускается без хранилища и с лишними аргументами', async () => {
    const deps = { prisma, readPassword: () => Promise.reject(new Error('no')) };

    await expect(runCommand(['media:cleanup'], deps)).rejects.toThrow('Хранилище недоступно');
    await expect(
      runCommand(['media:cleanup', '--force'], { ...deps, storage: () => storage }),
    ).rejects.toThrow('Команды');
  });
});
