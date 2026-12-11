import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  CONTENT_MEDIA_PER_WEDDING_LIMIT,
  collectMediaIds,
  DEFAULT_LANGUAGES,
  findPublishIssues,
  SITE_PAGE_KEY,
  sectionDraftSchema,
  siteSchemaOf,
  siteUrlOfHost,
  type ContentMedia,
  type FrontendKey,
  type PreviewKey,
  type PublishRejected,
  type SaveSectionRequest,
  type SectionDraft,
  type SiteSchema,
  type Website,
  type WebsiteSection,
} from '@wedding/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { AppConfig } from '../../shared/config.js';
import { APP_CONFIG } from '../../shared/config.module.js';
import { lockWedding } from '../../shared/locks.js';
import { mapPrismaErrors } from '../../shared/prisma-errors.js';
import { PhotoIngest } from '../gallery/photo-ingest.js';
import { subdomainOf, transferableHost } from '../site-domains/site-address.js';
import { PreviewKeys } from './preview-key.js';
import { SiteNotifier } from './site-notifier.js';

const sectionSelect = {
  id: true,
  sectionKey: true,
  version: true,
  content: true,
  updatedAt: true,
  translations: { select: { locale: true, content: true } },
} satisfies Prisma.WebsiteSectionSelect;

type SectionRow = Prisma.WebsiteSectionGetPayload<{ select: typeof sectionSelect }>;

const websiteSelect = {
  id: true,
  weddingId: true,
  frontendKey: true,
  status: true,
  pages: {
    where: { pageKey: SITE_PAGE_KEY },
    select: { id: true, sections: { select: sectionSelect } },
  },
  publications: {
    orderBy: { number: 'desc' },
    take: 1,
    select: { number: true, publishedAt: true },
  },
  // основной адрес сайта (ADR-01 плана site-domains)
  domains: {
    where: { isPrimary: true, verifiedAt: { not: null } },
    select: { hostname: true },
  },
  wedding: { select: { settings: { select: { languages: true, siteUrl: true } } } },
} satisfies Prisma.WeddingWebsiteSelect;

type WebsiteRow = Prisma.WeddingWebsiteGetPayload<{ select: typeof websiteSelect }>;

// Основной адрес сайта со схемой; запасной — siteUrl настроек (см. site-address.ts)
const siteUrlOf = (website: WebsiteRow): string | null => {
  const primary = website.domains[0];
  return primary ? siteUrlOfHost(primary.hostname) : (website.wedding.settings?.siteUrl ?? null);
};

// Снимок публикации (ADR-03): языки и разделы в форме хранения
export interface PublicationSnapshot {
  frontendKey: string;
  locales: string[];
  sections: Record<string, SectionDraft>;
}

const asObject = (value: Prisma.JsonValue): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

export const draftOf = (row: SectionRow): SectionDraft => ({
  content: asObject(row.content),
  translations: Object.fromEntries(
    row.translations.map((item) => [item.locale, asObject(item.content)]),
  ),
});

export const languagesOf = (languages: readonly string[] | undefined) =>
  languages?.length ? [...languages] : [...DEFAULT_LANGUAGES];

const notCreated = () => new NotFoundException('Сайт свадьбы ещё не создан');

export function schemaOf(frontendKey: string): SiteSchema {
  const schema = siteSchemaOf(frontendKey);
  // дизайн убрали из реестра, а сайт остался: править его нечем
  if (!schema) throw new ConflictException('Дизайн сайта больше не поддерживается');
  return schema;
}

const hasText = (value: unknown): boolean => {
  if (typeof value === 'string') return value.trim() !== '';
  if (value && typeof value === 'object') return Object.values(value).some(hasText);
  return false;
};

// Черновик сайта для админки: сохранение по разделу, публикация снимком (ADR-03)
@Injectable()
export class WebsiteService {
  private readonly baseDomain: string | undefined;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PhotoIngest) private readonly ingest: PhotoIngest,
    @Inject(PreviewKeys) private readonly previewKeys: PreviewKeys,
    @Inject(SiteNotifier) private readonly notifier: SiteNotifier,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    this.baseDomain = config.SITES_BASE_DOMAIN;
  }

  async get(weddingId: string): Promise<Website> {
    return this.toWebsite(await this.load(this.prisma, weddingId));
  }

  async create(weddingId: string, frontendKey: FrontendKey): Promise<Website> {
    const schema = schemaOf(frontendKey);
    await this.prisma.$transaction(async (tx) => {
      await lockWedding(tx, weddingId);
      const website = await this.createRow(tx, weddingId, frontendKey, schema);
      await this.createAddresses(tx, weddingId, website.id);
    });
    return this.get(weddingId);
  }

  private createRow(
    tx: Prisma.TransactionClient,
    weddingId: string,
    frontendKey: FrontendKey,
    schema: SiteSchema,
  ) {
    return mapPrismaErrors(
      () =>
        tx.weddingWebsite.create({
          data: {
            weddingId,
            frontendKey,
            pages: {
              create: {
                pageKey: SITE_PAGE_KEY,
                sections: {
                  create: schema.sections.map((section, index) => ({
                    sectionKey: section.key,
                    type: section.key,
                    sortOrder: index,
                  })),
                },
              },
            },
          },
          select: { id: true },
        }),
      { P2002: () => new ConflictException('Сайт у свадьбы уже есть') },
    );
  }

  // Адреса нового сайта (ADR-01 плана site-domains): прежний адрес из настроек становится
  // основным — по нему уже выданы ссылки; поддомен платформы — из slug, проверен сразу.
  // Занятый другой свадьбой адрес пропускается (ON CONFLICT DO NOTHING — и при гонке с
  // добавлением того же адреса): его добавит администратор в блоке «Адреса». Адрес, который
  // нельзя перенести (IP, другой порт), остаётся в настройках запасным.
  private async createAddresses(
    tx: Prisma.TransactionClient,
    weddingId: string,
    websiteId: string,
  ): Promise<void> {
    const wedding = await tx.wedding.findUniqueOrThrow({
      where: { id: weddingId },
      select: { slug: true, settings: { select: { siteUrl: true } } },
    });
    const now = new Date();

    const previous = wedding.settings?.siteUrl ? transferableHost(wedding.settings.siteUrl) : null;
    let hasPrimary = false;
    if (previous) {
      const { count } = await tx.domain.createMany({
        data: [{ websiteId, hostname: previous, kind: 'CUSTOM', isPrimary: true, verifiedAt: now }],
        skipDuplicates: true,
      });
      if (count === 1) {
        await tx.weddingSettings.update({ where: { weddingId }, data: { siteUrl: null } });
        hasPrimary = true;
      }
    }

    const subdomain = this.baseDomain ? subdomainOf(wedding.slug, this.baseDomain) : null;
    if (subdomain && subdomain !== previous) {
      await tx.domain.createMany({
        data: [
          {
            websiteId,
            hostname: subdomain,
            kind: 'SUBDOMAIN',
            isPrimary: !hasPrimary,
            verifiedAt: now,
          },
        ],
        skipDuplicates: true,
      });
    }
  }

  async saveSection(
    weddingId: string,
    sectionKey: string,
    body: SaveSectionRequest,
  ): Promise<WebsiteSection> {
    return this.prisma.$transaction(async (tx) => {
      const website = await this.load(tx, weddingId);
      const schema = schemaOf(website.frontendKey);
      const section = schema.sections.find((item) => item.key === sectionKey);
      if (!section) throw new NotFoundException('Такого раздела у дизайна нет');

      const parsed = sectionDraftSchema(section, schema.locales).safeParse({
        content: body.content,
        translations: body.translations,
      });
      if (!parsed.success) {
        throw new BadRequestException(
          parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
        );
      }

      // в наполнении — только фото наполнения этой свадьбы: id фото галереи (закрытый альбом,
      // непроверенная загрузка гостя) иначе стал бы публичным через сайт
      const mediaIds = [
        ...collectMediaIds(schema, { [sectionKey]: { content: parsed.data.content } }),
      ];
      if (mediaIds.length > 0) {
        const known = await tx.mediaAsset.count({
          where: { id: { in: mediaIds }, weddingId, photos: { none: {} } },
        });
        if (known !== mediaIds.length) {
          throw new BadRequestException('Фото не найдено среди фото сайта этой свадьбы');
        }
      }

      const page = website.pages[0];
      if (!page) throw notCreated();
      // раздел, добавленный в схему после создания сайта, появляется при первом сохранении
      const row = await tx.websiteSection.upsert({
        where: { pageId_sectionKey: { pageId: page.id, sectionKey } },
        create: {
          pageId: page.id,
          sectionKey,
          type: sectionKey,
          sortOrder: schema.sections.indexOf(section),
        },
        update: {},
        select: { id: true },
      });

      // правка по устаревшей версии ничего не перезаписывает (ADR-03)
      const { count } = await tx.websiteSection.updateMany({
        where: { id: row.id, version: body.version },
        data: {
          content: parsed.data.content as Prisma.InputJsonObject,
          version: { increment: 1 },
        },
      });
      if (count === 0) throw new ConflictException('Раздел только что изменил другой участник');

      await tx.websiteTranslation.deleteMany({ where: { sectionId: row.id } });
      const translations = Object.entries(parsed.data.translations).filter(([, texts]) =>
        hasText(texts),
      );
      if (translations.length > 0) {
        await tx.websiteTranslation.createMany({
          data: translations.map(([locale, texts]) => ({
            sectionId: row.id,
            locale,
            content: texts as Prisma.InputJsonObject,
          })),
        });
      }

      const saved = await tx.websiteSection.findUniqueOrThrow({
        where: { id: row.id },
        select: sectionSelect,
      });
      return this.toSection(sectionKey, saved);
    });
  }

  async publish(weddingId: string, userId: string): Promise<Website> {
    const siteUrl = await this.prisma.$transaction(async (tx) => {
      // публикации одной свадьбы идут по очереди: номер снимка не повторится
      await lockWedding(tx, weddingId);
      const website = await this.load(tx, weddingId);
      const schema = schemaOf(website.frontendKey);
      const locales = languagesOf(website.wedding.settings?.languages);

      const unsupported = locales.filter((locale) => !schema.locales.includes(locale));
      if (unsupported.length > 0) {
        throw new UnprocessableEntityException({
          message: `У дизайна нет языков: ${unsupported.join(', ')}. Поменяйте языки свадьбы`,
          issues: [],
        } satisfies PublishRejected);
      }

      const sections = this.draftsOf(website);
      const issues = findPublishIssues(schema, sections, locales);
      if (issues.length > 0) {
        throw new UnprocessableEntityException({
          message: 'Не всё заполнено',
          issues,
        } satisfies PublishRejected);
      }

      const snapshot: PublicationSnapshot = {
        frontendKey: website.frontendKey,
        locales,
        sections,
      };
      await tx.websitePublication.create({
        data: {
          websiteId: website.id,
          number: (website.publications[0]?.number ?? 0) + 1,
          snapshot: snapshot as unknown as Prisma.InputJsonObject,
          publishedById: userId,
        },
      });
      await tx.weddingWebsite.update({
        where: { id: website.id },
        data: { status: 'PUBLISHED' },
      });
      return siteUrlOf(website);
    });

    // после транзакции и без ожидания: сбой сайта не задерживает и не отменяет публикацию
    void this.notifier.notify(siteUrl, weddingId);
    return this.get(weddingId);
  }

  async unpublish(weddingId: string): Promise<Website> {
    const website = await this.load(this.prisma, weddingId);
    await this.prisma.weddingWebsite.update({
      where: { id: website.id },
      data: { status: 'UNPUBLISHED' },
    });
    void this.notifier.notify(siteUrlOf(website), weddingId);
    return this.get(weddingId);
  }

  async previewKey(weddingId: string): Promise<PreviewKey> {
    const website = await this.load(this.prisma, weddingId);
    const { key, expiresAt } = this.previewKeys.issue(weddingId);
    const siteUrl = siteUrlOf(website);

    return {
      key,
      expiresAt: expiresAt.toISOString(),
      url: siteUrl ? `${siteUrl}/preview?key=${encodeURIComponent(key)}` : null,
    };
  }

  // Фото наполнения (ADR-07): та же обработка, что у галереи; в наполнение попадает только id
  async uploadMedia(weddingId: string, bytes: Buffer): Promise<ContentMedia> {
    await this.load(this.prisma, weddingId);

    return this.ingest.ingestAsset(weddingId, bytes, async (tx, id, image) => {
      const count = await tx.mediaAsset.count({ where: { weddingId, photos: { none: {} } } });
      // только что созданный файл уже в счёте
      if (count > CONTENT_MEDIA_PER_WEDDING_LIMIT) {
        throw new ConflictException(
          `Достигнут предел: ${CONTENT_MEDIA_PER_WEDDING_LIMIT} фото сайта на свадьбу`,
        );
      }
      return { id, width: image.width, height: image.height };
    });
  }

  // Превью фото наполнения для админки: только файлы этой свадьбы вне галереи
  async isContentMedia(weddingId: string, assetId: string): Promise<boolean> {
    const asset = await this.prisma.mediaAsset.findFirst({
      where: { id: assetId, weddingId, photos: { none: {} } },
      select: { id: true },
    });
    return asset !== null;
  }

  // ---------- общее ----------

  private async load(db: Prisma.TransactionClient, weddingId: string): Promise<WebsiteRow> {
    const website = await db.weddingWebsite.findUnique({
      where: { weddingId },
      select: websiteSelect,
    });
    if (!website) throw notCreated();
    return website;
  }

  private draftsOf(website: WebsiteRow): Record<string, SectionDraft> {
    const rows = website.pages[0]?.sections ?? [];
    return Object.fromEntries(rows.map((row) => [row.sectionKey, draftOf(row)]));
  }

  private toSection(key: string, row: SectionRow | undefined): WebsiteSection {
    const draft = row ? draftOf(row) : { content: {}, translations: {} };
    return {
      key,
      version: row?.version ?? 0,
      content: draft.content,
      translations: draft.translations,
      updatedAt: row?.updatedAt.toISOString() ?? null,
    };
  }

  private toWebsite(website: WebsiteRow): Website {
    const schema = siteSchemaOf(website.frontendKey);
    const rows = new Map((website.pages[0]?.sections ?? []).map((row) => [row.sectionKey, row]));
    const keys = schema ? schema.sections.map((section) => section.key) : [...rows.keys()];
    const last = website.publications[0];
    const edited = [...rows.values()].filter((row) => row.version > 0);

    return {
      id: website.id,
      frontendKey: website.frontendKey,
      status: website.status,
      languages: languagesOf(website.wedding.settings?.languages),
      siteUrl: siteUrlOf(website),
      lastPublishedAt: last?.publishedAt.toISOString() ?? null,
      publicationCount: last?.number ?? 0,
      hasUnpublishedChanges: last
        ? edited.some((row) => row.updatedAt > last.publishedAt)
        : edited.length > 0,
      sections: keys.map((key) => this.toSection(key, rows.get(key))),
    };
  }
}
