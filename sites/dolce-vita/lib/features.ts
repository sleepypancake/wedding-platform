import { notFound } from 'next/navigation';
import { siteConfig, type FeatureName } from '@/site.config';
import { weddingIdFrom } from './wedding-host';

// Включена ли часть сайта (ADR-02). Единственное место, где читается site.config.ts для флагов.
export const isFeatureEnabled = (name: FeatureName): boolean => siteConfig.features[name];

const stub = (status: number) =>
  new Response(null, { status, headers: { 'cache-control': 'no-store' } });

// Обёртка маршрута API сайта: выключено — 404 без тела и без обращения к API. Включённая часть
// работает, только если свадьба известна: WEDDING_ID или адрес запроса (proxy.ts, ADR-02 плана
// site-domains); иначе сайт выложен неверно — 503 и одна строка в логе (без значений).
export function withFeature<Args extends unknown[]>(
  name: FeatureName,
  handler: (...args: Args) => Response | Promise<Response>,
): (...args: Args) => Promise<Response> {
  return async (...args) => {
    if (!isFeatureEnabled(name)) return stub(404);
    const request = args[0];
    if (!(request instanceof Request) || weddingIdFrom(request.headers) === null) {
      console.error(
        `[site] часть «${name}» включена, но свадьба не известна: нет WEDDING_ID и адреса`,
      );
      return stub(503);
    }
    return handler(...args);
  };
}

// Страница включаемой части: выключена — обычная страница 404
export function requireFeature(name: FeatureName): void {
  if (!isFeatureEnabled(name)) notFound();
}
