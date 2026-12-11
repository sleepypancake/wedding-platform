import { Resolver } from 'node:dns/promises';
import { Inject, Injectable } from '@nestjs/common';
import { isLocalHostname, type DomainProblem } from '@wedding/contracts';
import type { AppConfig } from '../../shared/config.js';
import { APP_CONFIG } from '../../shared/config.module.js';

// Запросы к DNS: отдельный интерфейс, его подменяют тесты (в DNS тесты не ходят)
export interface DnsLookup {
  cname(hostname: string): Promise<string[]>;
  addresses(hostname: string): Promise<string[]>;
}

// нет записи — пустой список; сбой DNS (таймаут, отказ сервера) тоже: администратор увидит
// «запись не найдена» и повторит проверку позже
const orEmpty = async (lookup: Promise<string[]>): Promise<string[]> => {
  try {
    return await lookup;
  } catch {
    return [];
  }
};

export function systemDnsLookup(): DnsLookup {
  // короткие ожидания: проверку ждёт администратор в админке
  const resolver = new Resolver({ timeout: 3_000, tries: 2 });
  return {
    cname: (hostname) => orEmpty(resolver.resolveCname(hostname)),
    addresses: async (hostname) => {
      const [v4, v6] = await Promise.all([
        orEmpty(resolver.resolve4(hostname)),
        orEmpty(resolver.resolve6(hostname)),
      ]);
      return [...v4, ...v6];
    },
  };
}

export type DomainVerdict = { ok: true } | { ok: false; problem: DomainProblem };

const withoutDot = (name: string) => name.toLowerCase().replace(/\.$/, '');

// Проверка своего домена (ADR-01 плана site-domains): CNAME на домен платформы или A/AAAA на
// адреса сервера из SITES_PUBLIC_IPS. Адреса *.localhost по RFC 6761 всегда ведут на свою машину
// и проверяются без DNS — их принимает только платформа, сама работающая на localhost.
@Injectable()
export class DomainVerifier {
  // подменяется в тестах
  dns: DnsLookup = systemDnsLookup();
  private readonly baseDomain: string | undefined;
  private readonly publicIps: readonly string[];

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.baseDomain = config.SITES_BASE_DOMAIN;
    this.publicIps = config.SITES_PUBLIC_IPS;
  }

  // есть ли с чем сверять: без домена платформы и адресов сервера свой домен не проверить
  get configured(): boolean {
    return Boolean(this.baseDomain) || this.publicIps.length > 0;
  }

  async check(hostname: string): Promise<DomainVerdict> {
    if (isLocalHostname(hostname)) return { ok: true };

    const [cnames, addresses] = await Promise.all([
      this.dns.cname(hostname),
      this.dns.addresses(hostname),
    ]);
    if (cnames.length === 0 && addresses.length === 0) return { ok: false, problem: 'NOT_FOUND' };

    const base = this.baseDomain ? withoutDot(this.baseDomain.replace(/:\d+$/, '')) : null;
    if (base && cnames.some((name) => withoutDot(name) === base)) return { ok: true };
    const ips = new Set(this.publicIps);
    if (addresses.some((address) => ips.has(address.toLowerCase()))) return { ok: true };
    return { ok: false, problem: 'WRONG_TARGET' };
  }
}
