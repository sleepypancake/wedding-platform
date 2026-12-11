import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DOMAINS_PER_WEBSITE_LIMIT,
  HOSTNAME_PROBLEM,
  normalizeHostname,
  siteUrlOfHost,
  type Domain,
  type DomainCheck,
  type SiteResolve,
  type WebsiteDomains,
} from '@wedding/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { AppConfig } from '../../shared/config.js';
import { APP_CONFIG } from '../../shared/config.module.js';
import { lockWedding } from '../../shared/locks.js';
import { mapPrismaErrors } from '../../shared/prisma-errors.js';
import { SiteNotifier } from '../site-content/site-notifier.js';
import { DomainVerifier } from './domain-verifier.js';
import {
  allowsLocalAddresses,
  isPlatformSubdomain,
  lookupHost,
  siteUrlOf,
} from './site-address.js';

const domainSelect = {
  id: true,
  hostname: true,
  kind: true,
  isPrimary: true,
  verifiedAt: true,
  createdAt: true,
} satisfies Prisma.DomainSelect;

type DomainRow = Prisma.DomainGetPayload<{ select: typeof domainSelect }>;

export const toDomain = (row: DomainRow): Domain => ({
  id: row.id,
  hostname: row.hostname,
  kind: row.kind,
  isPrimary: row.isPrimary,
  verifiedAt: row.verifiedAt?.toISOString() ?? null,
  url: siteUrlOfHost(row.hostname),
});

// основной — первым, дальше по времени добавления
const byPrimaryThenAge = (a: DomainRow, b: DomainRow) =>
  Number(b.isPrimary) - Number(a.isPrimary) || a.createdAt.getTime() - b.createdAt.getTime();

const notCreated = () => new NotFoundException('Сайт свадьбы ещё не создан');
const domainNotFound = () => new NotFoundException('Адреса нет');
// название чужой свадьбы не раскрывается (ADR-01)
const taken = () => new ConflictException('Адрес уже занят');

// Адреса сайта свадьбы (ADR-01 плана site-domains). Менять может только администратор
// платформы: от основного адреса зависят ссылки гостей.
@Injectable()
export class DomainsService {
  private readonly baseDomain: string | undefined;
  private readonly publicIps: readonly string[];

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(DomainVerifier) private readonly verifier: DomainVerifier,
    @Inject(SiteNotifier) private readonly notifier: SiteNotifier,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    this.baseDomain = config.SITES_BASE_DOMAIN;
    this.publicIps = config.SITES_PUBLIC_IPS;
  }

  async list(weddingId: string): Promise<WebsiteDomains> {
    const website = await this.website(this.prisma, weddingId);
    const rows = await this.prisma.domain.findMany({
      where: { websiteId: website.id },
      select: domainSelect,
    });
    return {
      domains: rows.sort(byPrimaryThenAge).map(toDomain),
      baseDomain: this.baseDomain ?? null,
      dnsTarget: {
        // CNAME указывает на имя без порта
        cname: this.baseDomain?.replace(/:\d+$/, '') ?? null,
        addresses: [...this.publicIps],
      },
    };
  }

  async add(weddingId: string, input: string): Promise<Domain> {
    const hostname = normalizeHostname(input, {
      allowLocal: allowsLocalAddresses(this.baseDomain),
    });
    if (!hostname) throw new BadRequestException(HOSTNAME_PROBLEM);
    // поддомен платформы DNS платформы уже покрывает записью *: он проверен сразу
    const subdomain = isPlatformSubdomain(hostname, this.baseDomain);

    const row = await this.prisma.$transaction(async (tx) => {
      await lockWedding(tx, weddingId);
      const website = await this.website(tx, weddingId);
      const existing = await tx.domain.findUnique({
        where: { hostname },
        select: { websiteId: true },
      });
      if (existing) {
        throw existing.websiteId === website.id
          ? new ConflictException('Этот адрес у сайта уже есть')
          : taken();
      }
      const count = await tx.domain.count({ where: { websiteId: website.id } });
      if (count >= DOMAINS_PER_WEBSITE_LIMIT) {
        throw new ConflictException(`У сайта не больше ${DOMAINS_PER_WEBSITE_LIMIT} адресов`);
      }
      const created = await mapPrismaErrors(
        () =>
          tx.domain.create({
            data: {
              websiteId: website.id,
              hostname,
              kind: subdomain ? 'SUBDOMAIN' : 'CUSTOM',
              verifiedAt: subdomain ? new Date() : null,
            },
            select: domainSelect,
          }),
        { P2002: taken },
      );
      return subdomain ? this.primaryIfNone(tx, website.id, created) : created;
    });
    return toDomain(row);
  }

  async remove(weddingId: string, domainId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockWedding(tx, weddingId);
      const domain = await this.domain(tx, weddingId, domainId);
      if (domain.isPrimary) {
        throw new ConflictException(
          'Основной адрес удалить нельзя: сначала сделайте основным другой',
        );
      }
      await tx.domain.delete({ where: { id: domain.id } });
    });
    await this.addressesChanged(weddingId);
  }

  async verify(weddingId: string, domainId: string): Promise<DomainCheck> {
    const domain = await this.domain(this.prisma, weddingId, domainId);
    if (domain.kind === 'CUSTOM' && !this.verifier.configured) {
      throw new ConflictException('Не заданы домен платформы и адреса сервера: проверить не с чем');
    }
    // поддомен платформы проверен с создания; DNS спрашивается без блокировки свадьбы
    const verdict =
      domain.kind === 'SUBDOMAIN'
        ? { ok: true as const }
        : await this.verifier.check(domain.hostname);
    if (!verdict.ok) {
      // неудачная проверка прежнюю не отменяет: адрес мог уже открывать сайт
      return { ok: false, problem: verdict.problem, domain: toDomain(domain) };
    }

    const row = await this.prisma.$transaction(async (tx) => {
      await lockWedding(tx, weddingId);
      const current = await this.domain(tx, weddingId, domainId);
      const verified = current.verifiedAt
        ? current
        : await tx.domain.update({
            where: { id: current.id },
            data: { verifiedAt: new Date() },
            select: domainSelect,
          });
      const website = await this.website(tx, weddingId);
      return this.primaryIfNone(tx, website.id, verified);
    });
    return { ok: true, problem: null, domain: toDomain(row) };
  }

  async makePrimary(weddingId: string, domainId: string): Promise<Domain> {
    const row = await this.prisma.$transaction(async (tx) => {
      await lockWedding(tx, weddingId);
      const domain = await this.domain(tx, weddingId, domainId);
      if (!domain.verifiedAt) {
        throw new ConflictException('Основным может стать только проверенный адрес');
      }
      if (domain.isPrimary) return domain;
      // один основной на сайт: частичный уникальный индекс не даст двух сразу
      await tx.domain.updateMany({
        where: { websiteId: domain.websiteId, isPrimary: true },
        data: { isPrimary: false },
      });
      return tx.domain.update({
        where: { id: domain.id },
        data: { isPrimary: true },
        select: domainSelect,
      });
    });
    await this.addressesChanged(weddingId);
    return toDomain(row);
  }

  // Сервер сайта помнит, чей адрес и какой основной (до 5 минут): после смены основного или
  // удаления адреса просим его забыть адреса свадьбы. Сбой не отменяет изменение
  private async addressesChanged(weddingId: string): Promise<void> {
    void this.notifier.notify(await siteUrlOf(this.prisma, weddingId), weddingId);
  }

  // ---------- сервер сайта (ADR-02) ----------

  // Свадьба по адресу: только проверенный адрес сайта нужного дизайна, иначе null (404)
  async resolve(host: string, frontendKey: string | undefined): Promise<SiteResolve | null> {
    const hostname = lookupHost(host);
    if (!hostname) return null;
    const row = await this.prisma.domain.findUnique({
      where: { hostname },
      select: {
        isPrimary: true,
        verifiedAt: true,
        website: {
          select: {
            weddingId: true,
            frontendKey: true,
            domains: {
              where: { isPrimary: true, verifiedAt: { not: null } },
              select: { hostname: true },
            },
          },
        },
      },
    });
    if (!row?.verifiedAt) return null;
    const { website } = row;
    if (frontendKey !== undefined && website.frontendKey !== frontendKey) return null;
    // основного нет (не должно быть) — адрес обслуживает сам себя, без перехода
    const primaryHost = website.domains[0]?.hostname ?? hostname;
    return {
      weddingId: website.weddingId,
      frontendKey: website.frontendKey,
      primaryHost,
      primaryUrl: siteUrlOfHost(primaryHost),
      isPrimary: primaryHost === hostname,
    };
  }

  // Выпускать ли сертификат для адреса (ADR-03): только проверенный адрес сайта
  async tlsAllowed(domain: string): Promise<boolean> {
    const hostname = lookupHost(domain);
    if (!hostname) return false;
    const row = await this.prisma.domain.findUnique({
      where: { hostname },
      select: { verifiedAt: true },
    });
    return Boolean(row?.verifiedAt);
  }

  // ---------- общее ----------

  private async website(db: Prisma.TransactionClient, weddingId: string) {
    const website = await db.weddingWebsite.findUnique({
      where: { weddingId },
      select: { id: true },
    });
    if (!website) throw notCreated();
    return website;
  }

  private async domain(db: Prisma.TransactionClient, weddingId: string, domainId: string) {
    const domain = await db.domain.findFirst({
      where: { id: domainId, website: { weddingId } },
      select: { ...domainSelect, websiteId: true },
    });
    if (!domain) throw domainNotFound();
    return domain;
  }

  // Первый проверенный адрес сайта без основного становится основным
  private async primaryIfNone(
    tx: Prisma.TransactionClient,
    websiteId: string,
    row: DomainRow,
  ): Promise<DomainRow> {
    if (row.isPrimary || !row.verifiedAt) return row;
    const primary = await tx.domain.count({ where: { websiteId, isPrimary: true } });
    if (primary > 0) return row;
    return tx.domain.update({
      where: { id: row.id },
      data: { isPrimary: true },
      select: domainSelect,
    });
  }
}
