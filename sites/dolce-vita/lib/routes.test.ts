// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Флаги выключены независимо от настоящего site.config.ts: когда владелица включит часть сайта,
// эти тесты про выключенное состояние не должны падать.
vi.mock('@/site.config', () => ({
  siteConfig: {
    locales: ['ru', 'en', 'hy'],
    mainLocale: 'ru',
    features: { rsvp: false, gallery: false },
  },
}));

const APP_DIR = join(import.meta.dirname, '..', 'app');

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

const files = walk(APP_DIR)
  .map((file) => relative(APP_DIR, file).split('\\').join('/'))
  .filter((file) => /(^|\/)(page\.tsx|route\.ts)$/.test(file));

// Открытые страницы сайта: всё остальное обязано быть закрыто флагом (ADR-02), поэтому новая
// страница или маршрут, не внесённые сюда, сразу ломают тест.
const OPEN = ['(site)/page.tsx', '[locale]/page.tsx'];

// Служебные маршруты наполнения сайта (план site-content): закрыты не флагом части, а своей
// проверкой — она и записана здесь рядом с маршрутом
const CONTENT: Record<string, string> = {
  // «Сайт не найден» для неизвестного адреса (ADR-02 site-domains): всегда 404 без обращения к API
  '(unknown)/site-not-found/page.tsx': 'notFound()',
  // варианты образца — только в режиме образца или в `next dev`
  '[locale]/samples/[sample]/page.tsx': "process.env.CONTENT_SOURCE === 'fixtures'",
  // черновик — только по ключу предпросмотра
  '(site)/preview/page.tsx': 'isPreviewKey(key)',
  // сброс кэша — только с секретом (lib/revalidate.ts)
  'api/revalidate/route.ts': 'handleRevalidate(',
  // фото наполнения — только из опубликованного или по ключу (lib/content-media.ts)
  'content-media/[assetId]/[variant]/route.ts': 'proxyContentMedia(',
};

const isGated = (file: string) => !OPEN.includes(file) && !(file in CONTENT);
const gated = files.filter(isGated);

// Какой флаг закрывает часть; для неизвестной части падаем, а не угадываем
function flagFor(file: string): 'rsvp' | 'gallery' {
  if (
    /^(invite|\[locale\]\/invite)\//.test(file) ||
    /^api\/guest\/(invitation|rsvp)\//.test(file)
  ) {
    return 'rsvp';
  }
  if (/^(gallery|\[locale\]\/gallery|media|api\/gallery|api\/guest\/uploads)\//.test(file)) {
    return 'gallery';
  }
  throw new Error(`${file}: не сказано, каким флагом закрыт маршрут (lib/routes.test.ts)`);
}

describe('карта маршрутов: всё включаемое закрыто флагом', () => {
  it('находит все страницы и маршруты включаемых частей', () => {
    // 4 страницы + 4 маршрута галереи + 4 маршрута гостя + media
    expect(gated.length).toBeGreaterThanOrEqual(13);
  });

  it('открытые страницы — только главная и страницы языков', () => {
    expect(files.filter((file) => OPEN.includes(file)).sort()).toEqual([...OPEN].sort());
  });

  it('у каждой закрытой части определён свой флаг', () => {
    for (const file of gated) expect(['rsvp', 'gallery']).toContain(flagFor(file));
  });

  it.each(gated.filter((file) => file.endsWith('page.tsx')))(
    '%s вызывает requireFeature',
    (file) => {
      const source = readFileSync(join(APP_DIR, file), 'utf8');
      expect(source).toContain(`requireFeature('${flagFor(file)}')`);
    },
  );

  it.each(gated.filter((file) => file.endsWith('route.ts')))(
    '%s: каждый обработчик обёрнут в withFeature',
    (file) => {
      const source = readFileSync(join(APP_DIR, file), 'utf8');
      const exported = source.match(/export (const|async function|function) \w+/g) ?? [];
      const wrapped =
        source.match(new RegExp(`export const \\w+ = withFeature\\(\\s*'${flagFor(file)}'`, 'g')) ??
        [];
      expect(exported.length).toBeGreaterThan(0);
      expect(wrapped).toHaveLength(exported.length);
    },
  );
});

describe('служебные маршруты наполнения', () => {
  it.each(Object.entries(CONTENT))('%s закрыт своей проверкой', (file, guard) => {
    expect(files).toContain(file);
    expect(readFileSync(join(APP_DIR, file), 'utf8')).toContain(guard);
  });
});

describe('выключенные части: 404 и ни одного обращения к сети', () => {
  afterEach(() => vi.unstubAllGlobals());

  const modules = import.meta.glob('../app/**/route.ts');
  const entries = Object.entries(modules).filter(([path]) => isGated(path.replace('../app/', '')));

  it('находит маршруты', () => {
    expect(entries.length).toBeGreaterThanOrEqual(9);
  });

  it.each(entries)('%s', async (_path, load) => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const routeModule = (await load()) as Record<string, unknown>;
    const handlers = Object.entries(routeModule).filter(([, value]) => typeof value === 'function');
    expect(handlers.length).toBeGreaterThan(0);

    for (const [method, handler] of handlers) {
      const request = new Request('http://site.test/x', {
        method,
        headers: { authorization: 'Bearer test-token' },
      });
      const params = Promise.resolve({
        albumId: '11111111-1111-4111-8111-111111111111',
        photoId: '22222222-2222-4222-8222-222222222222',
        path: ['a', 'b.jpg'],
      });
      const response: Response = await (handler as (...args: unknown[]) => Promise<Response>)(
        request,
        { params },
      );
      expect(response.status, `${method}`).toBe(404);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
