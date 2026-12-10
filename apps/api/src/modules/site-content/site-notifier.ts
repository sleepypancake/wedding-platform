import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AppConfig } from '../../shared/config.js';
import { APP_CONFIG } from '../../shared/config.module.js';

const TIMEOUT_MS = 5_000;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function isSafeTarget(siteUrl: string): boolean {
  try {
    const url = new URL(siteUrl);
    return url.protocol === 'https:' || (url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname));
  } catch {
    return false;
  }
}

// Просьба сайту свадьбы обновить страницы после публикации (ADR-04 плана site-content):
// POST {siteUrl}/api/revalidate с общим секретом. Сбой не отменяет публикацию: пишется строка
// в лог (без адреса и секрета), сайт обновится сам по таймеру.
@Injectable()
export class SiteNotifier {
  private readonly logger = new Logger(SiteNotifier.name);
  private readonly secret: string | undefined;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.secret = config.SITE_REVALIDATE_SECRET;
  }

  async notify(siteUrl: string | null): Promise<boolean> {
    if (!siteUrl || !this.secret) return false;
    // секрет общий для всех сайтов: открытым текстом он уходит только на свою машину
    if (!isSafeTarget(siteUrl)) {
      this.logger.warn('Сайт не попросили обновиться: адрес не https, секрет не отправлен');
      return false;
    }
    try {
      const response = await this.send(
        `${siteUrl.replace(/\/+$/, '')}/api/revalidate`,
        this.secret,
      );
      if (response.ok) return true;
      this.logger.warn(`Сайт не обновился после публикации: ответ ${response.status}`);
    } catch {
      this.logger.warn('Сайт не ответил на просьбу обновиться после публикации');
    }
    return false;
  }

  // отдельный метод — его подменяют тесты
  send(url: string, secret: string): Promise<Response> {
    return fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}` },
      // адрес задаёт только администратор платформы; перенаправления не идём
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }
}
