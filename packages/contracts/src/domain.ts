import { z } from 'zod';

// Адреса сайта свадьбы (ADR-01 плана site-domains): поддомен платформы и свои домены пары.

// предел длины имени по DNS
export const HOSTNAME_MAX_LENGTH = 253;
// адресов у одного сайта: поддомен, свой домен и пара старых, ведущих на основной
export const DOMAINS_PER_WEBSITE_LIMIT = 10;

export const domainKindSchema = z.enum(['SUBDOMAIN', 'CUSTOM']);
export type DomainKind = z.infer<typeof domainKindSchema>;

// URL есть и в браузере, и в Node; пакет собирается без типов окружения
declare const URL: new (input: string) => { hostname: string };

const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
const ALL_DIGITS = /^\d+$/;

// Адрес для разработки: имена *.localhost по RFC 6761 всегда ведут на свою машину
export const isLocalHostname = (host: string): boolean => {
  const name = host.replace(/:\d+$/, '');
  return name === 'localhost' || name.endsWith('.localhost');
};

export interface HostnameOptions {
  // *.localhost с портом — только в разработке (домен платформы сам на *.localhost)
  allowLocal?: boolean;
}

// Адрес в виде хранения: без схемы, пути и порта, в нижнем регистре, IDN — в punycode.
// null — это не адрес сайта: IP, `localhost` без поддомена, путь, схема, лишние символы.
export function normalizeHostname(
  input: string,
  { allowLocal = false }: HostnameOptions = {},
): string | null {
  const raw = input.trim().toLowerCase();
  if (raw === '' || raw.length > HOSTNAME_MAX_LENGTH + 6) return null;
  if (/[\s/?#@\\[\]]/.test(raw)) return null;

  const match = /^([^:]+)(?::(\d{1,5}))?$/.exec(raw);
  if (!match) return null;
  const [, name, port] = match;

  let hostname: string;
  try {
    // WHATWG URL переводит IDN в punycode одинаково в браузере и на сервере
    hostname = new URL(`http://${name}`).hostname.replace(/\.$/, '');
  } catch {
    return null;
  }
  if (hostname.length === 0 || hostname.length > HOSTNAME_MAX_LENGTH) return null;
  if (IPV4.test(hostname)) return null;

  const labels = hostname.split('.');
  if (labels.length < 2 || !labels.every((label) => LABEL.test(label))) return null;
  if (ALL_DIGITS.test(labels.at(-1)!)) return null;

  const local = hostname.endsWith('.localhost');
  if (local && !allowLocal) return null;
  if (port !== undefined) {
    const number = Number(port);
    if (!local || number < 1 || number > 65535) return null;
    return `${hostname}:${number}`;
  }
  return hostname;
}

// Адрес со схемой: https, для *.localhost и localhost (разработка) — http (ADR-01)
export const siteUrlOfHost = (host: string): string =>
  `${isLocalHostname(host) || host.startsWith('127.0.0.1') ? 'http' : 'https'}://${host}`;

export const HOSTNAME_PROBLEM = 'Нужен адрес вида example.test: без https://, пути и порта';

// Схема поля адреса; API передаёт allowLocal по своей настройке
export const hostnameSchema = (options: HostnameOptions = {}) =>
  z
    .string()
    .max(HOSTNAME_MAX_LENGTH + 6)
    .transform((value, context) => {
      const hostname = normalizeHostname(value, options);
      if (hostname === null) {
        context.addIssue({ code: 'custom', message: HOSTNAME_PROBLEM });
        return z.NEVER;
      }
      return hostname;
    });

// Запрос «добавить свой домен»: нормализует API, потому что от настройки зависит allowLocal
export const addDomainRequestSchema = z.object({
  hostname: z
    .string()
    .min(1)
    .max(HOSTNAME_MAX_LENGTH + 6),
});

export const domainSchema = z.object({
  id: z.guid(),
  hostname: z.string(),
  kind: domainKindSchema,
  isPrimary: z.boolean(),
  // null — ещё не проверен: сайт по нему не открывается, основным он стать не может
  verifiedAt: z.iso.datetime({ offset: true }).nullable(),
  // адрес со схемой для ссылки в админке
  url: z.string(),
});

// Куда направить свой домен у регистратора: CNAME на домен платформы или A/AAAA на адреса сервера
export const dnsTargetSchema = z.object({
  cname: z.string().nullable(),
  addresses: z.array(z.string()),
});

export const websiteDomainsSchema = z.object({
  domains: z.array(domainSchema),
  // домен платформы; null — не задан, поддомен не создаётся
  baseDomain: z.string().nullable(),
  dnsTarget: dnsTargetSchema,
});

// что не так с записью DNS
export const domainProblemSchema = z.enum(['NOT_FOUND', 'WRONG_TARGET']);
export type DomainProblem = z.infer<typeof domainProblemSchema>;

export const domainCheckSchema = z.object({
  ok: z.boolean(),
  problem: domainProblemSchema.nullable(),
  domain: domainSchema,
});

// Свадьба по адресу запроса для сервера сайта (ADR-02)
export const siteResolveSchema = z.object({
  weddingId: z.guid(),
  frontendKey: z.string(),
  // основной адрес без схемы и со схемой
  primaryHost: z.string(),
  primaryUrl: z.string(),
  // false — адрес не основной: сайт переводит гостя на основной (308)
  isPrimary: z.boolean(),
});

// Заголовок, в котором сервер сайта передаёт API свадьбу адреса: токен гостя чужой свадьбы
// на этом адресе не открывает семью (ADR-02)
export const SITE_WEDDING_HEADER = 'x-site-wedding-id';

// Тело POST <сайт>/api/revalidate: сайт сбрасывает кэш только этой свадьбы
export const revalidateRequestSchema = z.object({ weddingId: z.guid() });

export type AddDomainRequest = z.infer<typeof addDomainRequestSchema>;
export type Domain = z.infer<typeof domainSchema>;
export type DnsTarget = z.infer<typeof dnsTargetSchema>;
export type WebsiteDomains = z.infer<typeof websiteDomainsSchema>;
export type DomainCheck = z.infer<typeof domainCheckSchema>;
export type SiteResolve = z.infer<typeof siteResolveSchema>;
export type RevalidateRequest = z.infer<typeof revalidateRequestSchema>;
