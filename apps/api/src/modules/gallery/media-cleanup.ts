import type { PrismaClient } from '../../generated/prisma/client.js';
import {
  MEDIA_VARIANTS,
  type FileStorage,
  type MediaVariant,
} from '../../infrastructure/storage/file-storage.js';

// Файл без записи удаляется не раньше, чем через сутки: загрузка могла быть ещё в пути (ADR-05)
export const ORPHAN_MIN_AGE_MS = 24 * 60 * 60 * 1000;

const KEY_SHAPE = /^weddings\/([^/]+)\/([^/]+)\/([^/]+)$/;

export interface MediaCleanupReport {
  // файлы, у которых нет записи о фото
  orphans: { prefix: string; files: number; old: boolean }[];
  // удалено файлов (только с apply)
  deletedFiles: number;
  // записи, у которых нет части файлов
  missing: { assetId: string; weddingId: string; variants: MediaVariant[] }[];
  // файлы с ключом не по нашей схеме: не трогаем
  unknown: string[];
  // фото наполнения сайта, на которые не ссылаются ни черновик, ни снимки (ADR-07 site-content)
  unusedContent: { assetId: string; weddingId: string; old: boolean }[];
  // удалено фото наполнения (только с apply)
  deletedContent: number;
}

const GUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

// id фото, упомянутые в наполнении сайтов: черновики и все снимки. Поиск по всем строкам вида
// uuid: лишнее сохранится, но нужное не удалится даже после смены схемы дизайна
async function referencedContentMedia(prisma: PrismaClient): Promise<Set<string>> {
  const ids = new Set<string>();
  const scan = (value: unknown) => {
    for (const match of JSON.stringify(value ?? null).matchAll(GUID))
      ids.add(match[0].toLowerCase());
  };
  for (const section of await prisma.websiteSection.findMany({ select: { content: true } })) {
    scan(section.content);
  }
  for (const publication of await prisma.websitePublication.findMany({
    select: { snapshot: true },
  })) {
    scan(publication.snapshot);
  }
  return ids;
}

// Находит осиротевшие файлы и записи без файла. Без apply ничего не удаляет (ADR-05).
export async function cleanupMedia(options: {
  prisma: PrismaClient;
  storage: FileStorage;
  apply: boolean;
  now?: Date;
}): Promise<MediaCleanupReport> {
  const now = options.now ?? new Date();
  const files = await options.storage.list('weddings');
  const assets = await options.prisma.mediaAsset.findMany({
    select: { id: true, weddingId: true },
  });

  const known = new Set(assets.map(({ weddingId, id }) => `${weddingId}/${id}`));
  const present = new Map<string, Set<string>>();
  const groups = new Map<string, typeof files>();
  const unknown: string[] = [];

  for (const file of files) {
    const match = KEY_SHAPE.exec(file.key);
    if (!match) {
      unknown.push(file.key);
      continue;
    }
    const id = `${match[1]}/${match[2]}`;
    groups.set(id, [...(groups.get(id) ?? []), file]);
    present.set(id, (present.get(id) ?? new Set()).add(match[3]!));
  }

  const report: MediaCleanupReport = {
    orphans: [],
    deletedFiles: 0,
    missing: [],
    unknown,
    unusedContent: [],
    deletedContent: 0,
  };

  for (const [id, group] of groups) {
    if (known.has(id)) continue;
    const old = group.every(
      (file) => now.getTime() - file.modifiedAt.getTime() >= ORPHAN_MIN_AGE_MS,
    );
    report.orphans.push({ prefix: `weddings/${id}`, files: group.length, old });
    if (options.apply && old) {
      for (const file of group) {
        await options.storage.delete(file.key);
        report.deletedFiles += 1;
      }
    }
  }

  // фото вне галереи — фото наполнения сайта: без ссылок старше суток удаляются с apply
  const referenced = await referencedContentMedia(options.prisma);
  const loose = await options.prisma.mediaAsset.findMany({
    where: { photos: { none: {} } },
    select: { id: true, weddingId: true, createdAt: true },
  });
  for (const asset of loose) {
    if (referenced.has(asset.id.toLowerCase())) continue;
    const old = now.getTime() - asset.createdAt.getTime() >= ORPHAN_MIN_AGE_MS;
    report.unusedContent.push({ assetId: asset.id, weddingId: asset.weddingId, old });
    if (options.apply && old) {
      // запись первой: файлы без записи подберёт следующий запуск
      await options.prisma.mediaAsset.delete({ where: { id: asset.id } });
      for (const variant of MEDIA_VARIANTS) {
        await options.storage.delete(`weddings/${asset.weddingId}/${asset.id}/${variant}`);
      }
      report.deletedContent += 1;
    }
  }
  const removed = new Set(
    options.apply
      ? report.unusedContent.filter((item) => item.old).map((item) => item.assetId)
      : [],
  );

  for (const { id, weddingId } of assets) {
    if (removed.has(id)) continue;
    const have = present.get(`${weddingId}/${id}`) ?? new Set<string>();
    const variants = MEDIA_VARIANTS.filter((variant) => !have.has(variant));
    if (variants.length > 0) report.missing.push({ assetId: id, weddingId, variants });
  }

  return report;
}

export function formatCleanupReport(report: MediaCleanupReport, apply: boolean): string {
  const lines: string[] = [];
  const removable = report.orphans.filter((orphan) => orphan.old);

  lines.push(`Файлов без записи: ${report.orphans.length} (старше суток: ${removable.length})`);
  for (const orphan of report.orphans) {
    lines.push(
      `  ${orphan.prefix}: ${orphan.files} шт.${orphan.old ? '' : ' (свежие, не трогаем)'}`,
    );
  }
  lines.push(`Записей без части файлов: ${report.missing.length}`);
  for (const item of report.missing) {
    lines.push(`  фото-файл ${item.assetId}: нет ${item.variants.join(', ')}`);
  }
  const unusedOld = report.unusedContent.filter((item) => item.old);
  lines.push(
    `Фото сайта без ссылок из наполнения: ${report.unusedContent.length} (старше суток: ${unusedOld.length})`,
  );
  for (const item of report.unusedContent) {
    lines.push(`  фото-файл ${item.assetId}${item.old ? '' : ' (свежее, не трогаем)'}`);
  }
  if (report.unknown.length > 0) {
    lines.push(`Файлов с незнакомым ключом (не трогаем): ${report.unknown.length}`);
  }
  lines.push(
    apply
      ? `Удалено файлов: ${report.deletedFiles}; фото сайта: ${report.deletedContent}`
      : 'Ничего не удалено. Чтобы удалить файлы без записи и фото сайта без ссылок старше суток, добавьте --apply',
  );

  return lines.join('\n');
}
