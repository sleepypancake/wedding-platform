import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  DEFAULT_LANGUAGES,
  DEFAULT_TIMEZONE,
  type CreateWeddingRequest,
  type UpdateWeddingManagementRequest,
  type UpdateWeddingRequest,
  type Wedding,
} from '@wedding/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { mapPrismaErrors } from '../../shared/prisma-errors.js';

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
} satisfies Prisma.WeddingSelect;

type Row = Prisma.WeddingGetPayload<{ select: typeof select }>;

// у свадьбы, заведённой командой, настроек ещё нет
const toWedding = ({ settings, ...wedding }: Row): Wedding => ({
  ...wedding,
  eventDate: settings?.eventDate?.toISOString() ?? null,
  timezone: settings?.timezone ?? DEFAULT_TIMEZONE,
  rsvpDeadline: settings?.rsvpDeadline?.toISOString() ?? null,
  siteUrl: settings?.siteUrl ?? null,
  languages: settings?.languages?.length ? settings.languages : [...DEFAULT_LANGUAGES],
});

// undefined — не менять, null — стереть
const toDate = (value: string | null | undefined) => (value ? new Date(value) : value);

const slugTaken = () => new ConflictException('Свадьба с таким адресом уже есть');
const notFound = () => new NotFoundException();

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
      await mapPrismaErrors(() => this.prisma.wedding.update({ where: { id }, data, select }), {
        P2002: slugTaken,
        P2025: notFound,
      }),
    );
  }
}
