// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const config = vi.hoisted(() => ({
  siteConfig: {
    locales: ['ru', 'en', 'hy'],
    mainLocale: 'ru',
    features: { rsvp: false, gallery: false },
  },
}));
vi.mock('@/site.config', () => config);
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

import { isFeatureEnabled, requireFeature, withFeature } from './features';

describe('флаги сайта', () => {
  beforeEach(() => {
    config.siteConfig.features.rsvp = false;
    config.siteConfig.features.gallery = false;
    vi.stubEnv('WEDDING_ID', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('isFeatureEnabled читает настройку сайта', () => {
    expect(isFeatureEnabled('rsvp')).toBe(false);
    config.siteConfig.features.rsvp = true;
    expect(isFeatureEnabled('rsvp')).toBe(true);
    expect(isFeatureEnabled('gallery')).toBe(false);
  });

  it('withFeature: выключено — 404 без тела, обработчик не вызывается', async () => {
    const handler = vi.fn<(request: Request) => Promise<Response>>(async () => new Response('ok'));
    const response = await withFeature('gallery', handler)(new Request('http://site.test/x'));

    expect(response.status).toBe(404);
    expect(await response.text()).toBe('');
    expect(handler).not.toHaveBeenCalled();
  });

  it('withFeature: включено, а свадьба не известна — 503 и одна строка в логе без значений', async () => {
    config.siteConfig.features.gallery = true;
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const handler = vi.fn<(request: Request) => Promise<Response>>(async () => new Response('ok'));

    const response = await withFeature('gallery', handler)(new Request('http://site.test/x'));

    expect(response.status).toBe(503);
    expect(handler).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0]?.[0])).toContain('WEDDING_ID');
  });

  it('withFeature: свадьба из заголовка proxy.ts (один сервер на все свадьбы)', async () => {
    config.siteConfig.features.gallery = true;
    const handler = vi.fn<(request: Request) => Promise<Response>>(async () => new Response('ok'));
    const request = new Request('http://site.test/x', {
      headers: { 'x-site-wedding-id': '5a1e0000-0000-4000-8000-000000000001' },
    });

    expect((await withFeature('gallery', handler)(request)).status).toBe(200);
    expect(handler).toHaveBeenCalledOnce();
  });

  it('withFeature: включено и свадьба задана — вызывает обработчик с теми же аргументами', async () => {
    config.siteConfig.features.rsvp = true;
    vi.stubEnv('WEDDING_ID', '5a1e0000-0000-4000-8000-000000000002');
    const handler = vi.fn(async (_request: Request, ctx: { id: string }) => new Response(ctx.id));

    const response = await withFeature('rsvp', handler)(new Request('http://site.test/x'), {
      id: 'abc',
    });

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('abc');
  });

  it('requireFeature: выключено — 404 страницы, включено — ничего не делает', () => {
    expect(() => requireFeature('rsvp')).toThrow('NEXT_NOT_FOUND');
    config.siteConfig.features.rsvp = true;
    expect(() => requireFeature('rsvp')).not.toThrow();
  });
});
