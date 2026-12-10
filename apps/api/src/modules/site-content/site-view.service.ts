import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  collectMediaIds,
  DEFAULT_TIMEZONE,
  resolveContent,
  SITE_PAGE_KEY,
  siteSchemaOf,
  type ContentMediaVariant,
  type SectionDraft,
  type SiteContentResponse,
} from '@wedding/contracts';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import {
  FILE_STORAGE,
  variantKey,
  type FileStorage,
} from '../../infrastructure/storage/file-storage.js';
import { PreviewKeys } from './preview-key.js';
import { draftOf, languagesOf, type PublicationSnapshot } from './website.service.js';

// Любая причина отказа — одинаковый 404: сайт и посторонний не отличат «нет сайта» от «не
// опубликован» и «нет такого фото»
const notFound = () => new NotFoundException();

// Наполнение для сервера сайта свадьбы (ADR-04, ADR-07 плана site-content): опубликованный
// снимок без входа, черновик — по ключу предпросмотра, фото — только из них.
@Injectable()
export class SiteViewService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    @Inject(PreviewKeys) private readonly previewKeys: PreviewKeys,
  ) {}

  async published(weddingId: string): Promise<SiteContentResponse> {
    const { snapshot, publishedAt, settings } = await this.latest(weddingId);
    return this.response(snapshot.frontendKey, snapshot.sections, snapshot.locales, settings, {
      publishedAt,
    });
  }

  async preview(weddingId: string, key: string | undefined): Promise<SiteContentResponse> {
    if (!this.previewKeys.verify(weddingId, key)) throw notFound();
    const { website, settings } = await this.draft(weddingId);
    const schema = siteSchemaOf(website.frontendKey);
    if (!schema) throw notFound();
    // в предпросмотре — языки свадьбы, которые знает дизайн; незаполненное остаётся пустым
    const languages = languagesOf(settings?.languages).filter((locale) =>
      schema.locales.includes(locale),
    );
    const locales = languages.length > 0 ? languages : [schema.locales[0]!];
    return this.response(website.frontendKey, website.sections, locales, settings, {
      publishedAt: null,
    });
  }

  // Файл фото наполнения: есть в последнем снимке (или в черновике при предпросмотре)
  async media(
    weddingId: string,
    assetId: string,
    variant: ContentMediaVariant,
    key: string | undefined,
  ): Promise<Buffer> {
    const id = assetId.toLowerCase();
    let allowed: boolean;
    if (key !== undefined) {
      if (!this.previewKeys.verify(weddingId, key)) throw notFound();
      const { website } = await this.draft(weddingId);
      const schema = siteSchemaOf(website.frontendKey);
      allowed = schema ? collectMediaIds(schema, website.sections).has(id) : false;
    } else {
      const { snapshot } = await this.latest(weddingId);
      const schema = siteSchemaOf(snapshot.frontendKey);
      allowed = schema ? collectMediaIds(schema, snapshot.sections).has(id) : false;
    }
    if (!allowed) throw notFound();
    // и только фото наполнения: фото галереи сайт не отдаёт, даже если id попал в снимок
    const asset = await this.prisma.mediaAsset.findFirst({
      where: { id, weddingId, photos: { none: {} } },
      select: { id: true },
    });
    if (!asset) throw notFound();

    const file = await this.storage.get(variantKey(weddingId, id, variant));
    if (!file) throw notFound();
    return file;
  }

  // ---------- общее ----------

  private async latest(weddingId: string) {
    const website = await this.prisma.weddingWebsite.findUnique({
      where: { weddingId },
      select: {
        status: true,
        publications: {
          orderBy: { number: 'desc' },
          take: 1,
          select: { snapshot: true, publishedAt: true },
        },
        wedding: { select: { settings: { select: settingsSelect } } },
      },
    });
    const publication = website?.publications[0];
    if (!website || website.status !== 'PUBLISHED' || !publication) throw notFound();

    return {
      snapshot: publication.snapshot as unknown as PublicationSnapshot,
      publishedAt: publication.publishedAt,
      settings: website.wedding.settings,
    };
  }

  private async draft(weddingId: string) {
    const website = await this.prisma.weddingWebsite.findUnique({
      where: { weddingId },
      select: {
        frontendKey: true,
        pages: {
          where: { pageKey: SITE_PAGE_KEY },
          select: {
            sections: {
              select: {
                id: true,
                sectionKey: true,
                version: true,
                content: true,
                updatedAt: true,
                translations: { select: { locale: true, content: true } },
              },
            },
          },
        },
        wedding: { select: { settings: { select: settingsSelect } } },
      },
    });
    if (!website) throw notFound();
    const sections = Object.fromEntries(
      (website.pages[0]?.sections ?? []).map((row) => [row.sectionKey, draftOf(row)]),
    );
    return {
      website: { frontendKey: website.frontendKey, sections },
      settings: website.wedding.settings,
    };
  }

  private response(
    frontendKey: string,
    sections: Record<string, SectionDraft>,
    locales: string[],
    settings: Settings | null,
    { publishedAt }: { publishedAt: Date | null },
  ): SiteContentResponse {
    const schema = siteSchemaOf(frontendKey);
    if (!schema) throw notFound();
    return {
      frontendKey,
      locales,
      eventDate: settings?.eventDate?.toISOString() ?? null,
      timezone: settings?.timezone ?? DEFAULT_TIMEZONE,
      publishedAt: publishedAt?.toISOString() ?? null,
      content: Object.fromEntries(
        locales.map((locale) => [locale, resolveContent(schema, sections, locale)]),
      ),
    };
  }
}

const settingsSelect = { eventDate: true, timezone: true, languages: true } as const;

interface Settings {
  eventDate: Date | null;
  timezone: string;
  languages: string[];
}
