import { Inject, Injectable, Logger } from '@nestjs/common';
import type { RevalidateRequest } from '@wedding/contracts';
import type { AppConfig } from '../../shared/config.js';
import { APP_CONFIG } from '../../shared/config.module.js';

const TIMEOUT_MS = 5_000;
// адреса разработки: localhost и *.localhost (RFC 6761) — своя машина
const isLocal = (hostname: string) =>
  ['localhost', '127.0.0.1', '[::1]'].includes(hostname) || hostname.endsWith('.localhost');

export function isSafeTarget(siteUrl: string): boolean {
  try {
    const url = new URL(siteUrl);
    return url.protocol === 'https:' || (url.protocol === 'http:' && isLocal(url.hostname));
  } catch {
    return false;
  }
}

// Просьба сайту свадьбы обновить страницы после публикации и смены адресов (ADR-04 плана
// site-content): POST …/api/revalidate с общим секретом и id свадьбы в теле — один сервер сайта
// обслуживает много свадеб и сбрасывает кэш только этой (ADR-02 плана site-domains). Адрес —
// SITES_INTERNAL_URL, если задан: свой домен пары может смотреть на чужой сервер, и секрет туда
// уходить не должен; иначе — основной адрес сайта. Сбой не отменяет действие: пишется строка
// в лог (без адреса и секрета), сайт обновится по таймеру.
@Injectable()
export class SiteNotifier {
  private readonly logger = new Logger(SiteNotifier.name);
  private readonly secret: string | undefined;
  private readonly internalUrl: string | undefined;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.secret = config.SITE_REVALIDATE_SECRET;
    this.internalUrl = config.SITES_INTERNAL_URL;
  }

  async notify(siteUrl: string | null, weddingId: string): Promise<boolean> {
    if (!this.secret) return false;
    // внутренний адрес задаёт владелица на сервере API: ему можно и по http внутри сети
    const target = this.internalUrl ?? siteUrl;
    if (!target) return false;
    // секрет общий для всех сайтов: открытым текстом он уходит только на свою машину
    if (!this.internalUrl && !isSafeTarget(target)) {
      this.logger.warn('Сайт не попросили обновиться: адрес не https, секрет не отправлен');
      return false;
    }
    try {
      const response = await this.send(
        `${target.replace(/\/+$/, '')}/api/revalidate`,
        this.secret,
        { weddingId } satisfies RevalidateRequest,
      );
      if (response.ok) return true;
      this.logger.warn(`Сайт не обновился после публикации: ответ ${response.status}`);
    } catch {
      this.logger.warn('Сайт не ответил на просьбу обновиться после публикации');
    }
    return false;
  }

  // отдельный метод — его подменяют тесты
  send(url: string, secret: string, body: RevalidateRequest): Promise<Response> {
    return fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      // адрес задаёт только администратор платформы; по перенаправлениям не идём
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }
}
