import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DEFAULT_LANGUAGES,
  DEFAULT_TIMEZONE,
  siteSchemaOf,
  type CreateWeddingRequest,
  type UpdateWeddingManagementRequest,
  type UpdateWeddingRequest,
  type Wedding,
} from '@wedding/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { lockWedding } from '../../shared/locks.js';
import { mapPrismaErrors } from '../../shared/prisma-errors.js';
import { siteAddressSelect, siteUrlFrom } from '../site-domains/site-address.js';

const select = {
  id: true,
  name: true,
  slug: true,
  status: true,
  settings: {
    select: {
      eventDate: true,
      timezone: true,
      rsvpDeadline: true,
      siteUrl: true,
      languages: true,
    },
  },
  website: siteAddressSelect.website,
} satisfies Prisma.WeddingSelect;

type Row = Prisma.WeddingGetPayload<{ select: typeof select }>;

// у свадьбы, заведённой командой, настроек ещё нет
const toWedding = ({ settings, website, ...wedding }: Row): Wedding => ({
  ...wedding,
  eventDate: settings?.eventDate?.toISOString() ?? null,
  timezone: settings?.timezone ?? DEFAULT_TIMEZONE,
  rsvpDeadline: settings?.rsvpDeadline?.toISOString() ?? null,
  // у свадьбы с сайтом — основной адрес (ADR-01 плана site-domains)
  siteUrl: siteUrlFrom({ settings, website }),
  languages: settings?.languages?.length ? settings.languages : [...DEFAULT_LANGUAGES],
  siteFrontendKey: website?.frontendKey ?? null,
});

// undefined — не менять, null — стереть
const toDate = (value: string | null | undefined) => (value ? new Date(value) : value);

const slugTaken = () => new ConflictException('Свадьба с таким адресом уже есть');
const addressesInSite = () =>
  new ConflictException('У свадьбы есть сайт: адреса — в разделе «Сайт», блок «Адреса»');
const notFound = () => new NotFoundException();

// У свадьбы с сайтом языки — только из языков его дизайна (ADR-04 плана site-domains)
function checkDesignLanguages(frontendKey: string, languages: readonly string[]): void {
  const schema = siteSchemaOf(frontendKey);
  if (!schema) return;
  const unsupported = languages.filter((locale) => !schema.locales.includes(locale));
  if (unsupported.length > 0) {
    throw new BadRequestException(`У дизайна сайта нет языков: ${unsupported.join(', ')}`);
  }
}

@Injectable()
export class WeddingsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async create({ name, slug, eventDate, timezone }: CreateWeddingRequest): Promise<Wedding> {
    const data = {
      name,
      slug,
      settings: { create: { eventDate: toDate(eventDate), timezone } },
    };

    return toWedding(
      await mapPrismaErrors(() => this.prisma.wedding.create({ data, select }), {
        P2002: slugTaken,
      }),
    );
  }

  async get(id: string): Promise<Wedding> {
    const wedding = await this.prisma.wedding.findUnique({ where: { id }, select });
    if (!wedding) throw notFound();
    return toWedding(wedding);
  }

  async update(
    id: string,
    { name, eventDate, timezone, rsvpDeadline }: UpdateWeddingRequest,
  ): Promise<Wedding> {
    const settings = {
      eventDate: toDate(eventDate),
      timezone,
      rsvpDeadline: toDate(rsvpDeadline),
    };
    const changesSettings =
      eventDate !== undefined || timezone !== undefined || rsvpDeadline !== undefined;
    const data = {
      name,
      settings: changesSettings ? { upsert: { create: settings, update: settings } } : undefined,
    };

    return toWedding(
      await mapPrismaErrors(() => this.prisma.wedding.update({ where: { id }, data, select }), {
        P2025: notFound,
      }),
    );
  }

  async updateManagement(
    id: string,
    { slug, status, siteUrl, languages }: UpdateWeddingManagementRequest,
  ): Promise<Wedding> {
    const settings = { siteUrl, languages };
    const changesSettings = siteUrl !== undefined || languages !== undefined;
    const data = {
      slug,
      status,
      settings: changesSettings ? { upsert: { create: settings, update: settings } } : undefined,
    };

    return toWedding(
      await this.prisma.$transaction(async (tx) => {
        if (changesSettings) {
          // сайт, адрес и языки меняются под блокировкой свадьбы: сайт не появится между
          // проверкой и записью
          await lockWedding(tx, id);
          const website = await tx.weddingWebsite.findUnique({
            where: { weddingId: id },
            select: { frontendKey: true },
          });
          if (website && siteUrl !== undefined) throw addressesInSite();
          // языки и здесь — только языки дизайна сайта, как в PUT …/languages (ADR-04)
          if (website && languages !== undefined)
            checkDesignLanguages(website.frontendKey, languages);
        }
        return mapPrismaErrors(() => tx.wedding.update({ where: { id }, data, select }), {
          P2002: slugTaken,
          P2025: notFound,
        });
      }),
    );
  }

  // Языки сайта (ADR-04 плана site-domains): у свадьбы с сайтом — только языки его дизайна.
  // Выключение языка тексты наполнения и анкеты не стирает.
  async updateLanguages(id: string, languages: string[]): Promise<Wedding> {
    return toWedding(
      await this.prisma.$transaction(async (tx) => {
        await lockWedding(tx, id);
        const wedding = await tx.wedding.findUnique({
          where: { id },
          select: { website: { select: { frontendKey: true } } },
        });
        if (!wedding) throw notFound();
        if (wedding.website) checkDesignLanguages(wedding.website.frontendKey, languages);
        return tx.wedding.update({
          where: { id },
          data: { settings: { upsert: { create: { languages }, update: { languages } } } },
          select,
        });
      }),
    );
  }
}
