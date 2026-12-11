import { isLocalHostname, normalizeHostname, siteUrlOfHost } from '@wedding/contracts';
import type { Prisma } from '../../generated/prisma/client.js';

// Основной адрес сайта свадьбы (ADR-01 плана site-domains): от него строятся ссылки
// приглашений, адрес предпросмотра и сброс кэша. Единственное место этого правила.

export const siteAddressSelect = {
  settings: { select: { siteUrl: true } },
  website: {
    select: {
      frontendKey: true,
      domains: {
        where: { isPrimary: true, verifiedAt: { not: null } },
        select: { hostname: true },
      },
    },
  },
} satisfies Prisma.WeddingSelect;

export type SiteAddressRow = Prisma.WeddingGetPayload<{ select: typeof siteAddressSelect }>;

// Основной проверенный адрес сайта со схемой. Запасной — siteUrl из настроек: у свадьбы без
// сайта (демо на WEDDING_ID) и у сайта, чей адрес миграция не смогла перенести (занят).
export function siteUrlFrom(row: SiteAddressRow | null): string | null {
  const primary = row?.website?.domains[0];
  if (primary) return siteUrlOfHost(primary.hostname);
  return row?.settings?.siteUrl ?? null;
}

export async function siteUrlOf(
  db: Prisma.TransactionClient,
  weddingId: string,
): Promise<string | null> {
  const row = await db.wedding.findUnique({ where: { id: weddingId }, select: siteAddressSelect });
  return siteUrlFrom(row);
}

// Хост из адреса со схемой (siteUrl настроек): https://example.test → example.test
export function hostOfSiteUrl(siteUrl: string): string | null {
  const match = /^https?:\/\/([^/]+)\/?$/i.exec(siteUrl);
  return match ? match[1]!.toLowerCase() : null;
}

// Хост siteUrl настроек, который переносится в адреса нового сайта: как его ищет API (без
// :80/:443), имя домена без IP и порта; адрес разработки (*.localhost) — с портом. Правило
// то же, что у миграции 20261211200000_site_domains. null — адрес остаётся в настройках
export function transferableHost(siteUrl: string): string | null {
  const raw = hostOfSiteUrl(siteUrl);
  const host = raw === null ? null : lookupHost(raw);
  if (host === null) return null;
  if (isLocalHostname(host)) return host;
  return normalizeHostname(host) === host ? host : null;
}

// Поддомен платформы для сайта: <slug>.<домен платформы>, порт — у домена разработки
export function subdomainOf(slug: string, baseDomain: string): string {
  return `${slug}.${baseDomain}`;
}

// Адрес — поддомен платформы: ровно одна метка перед доменом платформы
export function isPlatformSubdomain(hostname: string, baseDomain: string | undefined): boolean {
  if (!baseDomain) return false;
  const suffix = `.${baseDomain}`;
  if (!hostname.endsWith(suffix)) return false;
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(hostname.slice(0, -suffix.length));
}

// Свои адреса *.localhost принимаются, только когда сама платформа работает на localhost
export const allowsLocalAddresses = (baseDomain: string | undefined): boolean =>
  baseDomain !== undefined && isLocalHostname(baseDomain);

// Адрес из заголовка Host для поиска: нижний регистр, без точки в конце и без стандартного
// порта. Другой порт сохраняется: адреса разработки хранятся с портом. null — не адрес.
export function lookupHost(host: string): string | null {
  const value = host
    .trim()
    .toLowerCase()
    .replace(/\.(?=:\d+$|$)/, '')
    .replace(/:(80|443)$/, '');
  if (value === '' || value.length > 260 || !/^[a-z0-9.-]+(:\d{1,5})?$/.test(value)) return null;
  return value;
}
