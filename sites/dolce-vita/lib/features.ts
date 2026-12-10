import { notFound } from 'next/navigation';
import { siteConfig, type FeatureName } from '@/site.config';

// Включена ли часть сайта (ADR-02). Единственное место, где читается site.config.ts для флагов.
export const isFeatureEnabled = (name: FeatureName): boolean => siteConfig.features[name];

// Включённая часть работает только если сайт знает свою свадьбу: иначе он выложен неверно
export const isWeddingConfigured = (): boolean => Boolean(process.env.WEDDING_ID);

const stub = (status: number) =>
  new Response(null, { status, headers: { 'cache-control': 'no-store' } });

// Обёртка маршрута API сайта: выключено — 404 без тела и без обращения к API;
// включено без WEDDING_ID — 503 и одна строка в логе (без значений).
export function withFeature<Args extends unknown[]>(
  name: FeatureName,
  handler: (...args: Args) => Response | Promise<Response>,
): (...args: Args) => Promise<Response> {
  return async (...args) => {
    if (!isFeatureEnabled(name)) return stub(404);
    if (!isWeddingConfigured()) {
      console.error(`[site] часть «${name}» включена, но WEDDING_ID не задан`);
      return stub(503);
    }
    return handler(...args);
  };
}

// Страница включаемой части: выключена — обычная страница 404
export function requireFeature(name: FeatureName): void {
  if (!isFeatureEnabled(name)) notFound();
}
