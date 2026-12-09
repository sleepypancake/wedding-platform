// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const APP_DIR = join(import.meta.dirname, '..', 'app');

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

const files = walk(APP_DIR)
  .map((file) => relative(APP_DIR, file).split('\\').join('/'))
  .filter((file) => /(^|\/)(page\.tsx|route\.ts)$/.test(file));

// части сайта, закрытые флагами (ADR-02), и флаг для каждой
const GATED = /^(invite|gallery|api\/guest|api\/gallery|media|\[locale\]\/(invite|gallery))\//;
const flagFor = (file: string): 'rsvp' | 'gallery' =>
  /^(invite|\[locale\]\/invite)\//.test(file) || /^api\/guest\/(invitation|rsvp)\//.test(file)
    ? 'rsvp'
    : 'gallery';

const gated = files.filter((file) => GATED.test(file));

describe('карта маршрутов: всё включаемое закрыто флагом', () => {
  it('находит все страницы и маршруты включаемых частей', () => {
    // 4 страницы + 4 маршрута галереи + 4 маршрута гостя + media
    expect(gated.length).toBeGreaterThanOrEqual(13);
  });

  it('вне включаемых частей нет маршрутов API (новый маршрут надо отнести к флагу)', () => {
    const others = files.filter((file) => file.endsWith('route.ts') && !GATED.test(file));
    expect(others).toEqual([]);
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

describe('выключенные части: 404 и ни одного обращения к сети', () => {
  afterEach(() => vi.unstubAllGlobals());

  const modules = import.meta.glob('../app/**/route.ts');
  const entries = Object.entries(modules).filter(([path]) =>
    GATED.test(path.replace('../app/', '')),
  );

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
