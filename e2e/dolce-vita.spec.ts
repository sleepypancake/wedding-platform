import { expect, test, type Page } from '@playwright/test';
import { DOLCE_URL } from '../playwright.config';
import { collectErrors } from './helpers';

// Сайт dolce-vita: одна страница-приглашение на трёх языках с блоком RSVP, галерея выключена
// флагом. На образце текстов блок RSVP показывает вымышленную семью, поэтому API не нужен (его
// адрес в конфиге указывает на закрытый порт). Ответ по настоящей ссылке — в site-content.spec.

const LOCALES = ['ru', 'en', 'hy'] as const;

// Прокручивает страницу целиком, чтобы подгрузились отложенные картинки и шрифты
async function scrollThrough(page: Page): Promise<void> {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  const step = await page.evaluate(() => window.innerHeight / 2);
  for (let y = 0; y < height; y += step) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(40);
  }
}

// Смещение линии: 1 — не нарисована, 0 — нарисована целиком (значение вида `calc(0.5px)` или `0%`)
async function lineOffset(page: Page): Promise<number> {
  const value = await page.evaluate(
    () => getComputedStyle(document.querySelector('.draw-narrow path') as Element).strokeDashoffset,
  );
  return Number(/-?[\d.]+/.exec(value)?.[0] ?? Number.NaN);
}

// язык браузера русский: иначе страница `/` переведёт на язык браузера
test.describe('главная', () => {
  test.use({ locale: 'ru-RU' });

  test('открывается на русском без ошибок и без обращений к API', async ({ page }) => {
    const errors = collectErrors(page);
    const api: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.pathname.startsWith('/api/') || url.port === '3199') api.push(request.url());
    });

    await page.goto(DOLCE_URL);
    await scrollThrough(page);

    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Анна\s*и Михаил/);
    await expect(page.getByRole('listitem').filter({ hasText: '15:30' })).toBeVisible();
    expect(errors).toEqual([]);
    expect(api).toEqual([]);
  });
});

for (const locale of LOCALES) {
  test(`/${locale}: свой lang и текст на своём языке`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto(`${DOLCE_URL}/${locale}`);

    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(page.getByRole('navigation', { name: /.+/ }).first()).toBeVisible();
    await expect(
      page.getByRole('link', {
        name: locale === 'ru' ? 'Русский' : locale === 'en' ? 'English' : 'Հայերեն',
      }),
    ).toHaveAttribute('aria-current', 'page');
    expect(errors).toEqual([]);
  });
}

// Noto Sans Armenian грузится везде: подпись «Հայերեն» в переключателе языка набрана им.
// Армянский шрифт с засечками для заголовков нужен только на /hy.
test('/hy: армянский шрифт с засечками загружается, на русском — нет', async ({ page }) => {
  const loaded = () =>
    page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts]
        .filter((font) => /armenianSerif/i.test(font.family) && font.status === 'loaded')
        .map((font) => font.family);
    });

  await page.goto(`${DOLCE_URL}/hy`);
  await expect.poll(loaded).not.toEqual([]);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Աննա');

  await page.goto(`${DOLCE_URL}/ru`);
  expect(await loaded()).toEqual([]);
});

test.describe('язык браузера hy-AM', () => {
  test.use({ locale: 'hy-AM' });

  test('со страницы / переводит на /hy', async ({ page }) => {
    await page.goto(DOLCE_URL);
    await expect(page).toHaveURL(`${DOLCE_URL}/hy`);
    await expect(page.locator('html')).toHaveAttribute('lang', 'hy');
  });
});

test('выбор в переключателе запоминается после перезагрузки /', async ({ page }) => {
  await page.goto(`${DOLCE_URL}/ru`);
  await page.getByRole('link', { name: 'English' }).click();
  await expect(page).toHaveURL(`${DOLCE_URL}/en`);

  await page.goto(DOLCE_URL);
  await expect(page).toHaveURL(`${DOLCE_URL}/en`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  // и «русский» запоминается тоже: язык браузера (английский) его не перебивает
  await page.getByRole('link', { name: /Русский/ }).click();
  expect(await page.evaluate(() => Object.values(localStorage))).toContain('ru');
  await page.goto(DOLCE_URL);
  // переход делает скрипт после загрузки страницы: ждём его и убеждаемся, что его не было
  await expect(page.locator('.countdown')).not.toBeEmpty();
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(`${DOLCE_URL}/`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
});

// основной образец на всех языках и варианты наполнения: 1, 4, 12 и 15 событий, 1–4 точки,
// пустой, текстовый, сеткой и полный дресс-код, 0 и 6 пожеланий
const LAYOUT_PAGES = [
  ...LOCALES,
  'ru/samples/e1-p1-dempty-w0',
  'ru/samples/e4-p4-dtext-w0',
  'en/samples/e12-p2-dfull-w6',
  'hy/samples/e15-p3-dgrid-w6',
];

for (const width of [320, 375, 430, 1280]) {
  for (const path of LAYOUT_PAGES) {
    test(`нет боковой прокрутки: ${width} px, ${path}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${DOLCE_URL}/${path}`);
      await scrollThrough(page);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);

      // `.site` обрезает всё лишнее (overflow-x: clip), поэтому прокрутки нет и при обрезанном
      // тексте: проверяем сами рамки текста и картинок содержимого (украшения и фон не в счёт)
      const outside = await page.evaluate(() => {
        const vw = window.innerWidth;
        const bad: string[] = [];
        document
          .querySelectorAll<HTMLElement>(
            '.site h1, .site h2, .site h3, .site p, .site time, .site li, .site a',
          )
          .forEach((el) => {
            if (el.closest('.decor, .draw, .welcome-scene') || !el.getClientRects().length) return;
            const box = el.getBoundingClientRect();
            if (box.width && (box.right > vw + 1 || box.left < -1)) {
              bad.push(
                `${el.tagName} «${(el.textContent ?? '').trim().slice(0, 24)}» ${Math.round(box.left)}…${Math.round(box.right)}`,
              );
            }
          });
        document
          .querySelectorAll<HTMLElement>('.ev img, .church, .map-art, .dress-grid img')
          .forEach((el) => {
            const box = el.getBoundingClientRect();
            if (box.right > vw + 1 || box.left < -1)
              bad.push(`${el.className} ${Math.round(box.left)}…${Math.round(box.right)}`);
          });
        return bad;
      });
      expect(outside).toEqual([]);
    });
  }
}

test('выключенные части сайта отвечают 404', async ({ request }) => {
  for (const path of ['/gallery', '/ru/gallery', '/media/x']) {
    expect((await request.get(`${DOLCE_URL}${path}`)).status(), path).toBe(404);
  }
  // методы, которые есть у маршрутов шаблона: при выключенном флаге ответ тот же — 404
  expect((await request.get(`${DOLCE_URL}/api/gallery/public`)).status()).toBe(404);
});

test.describe('блок RSVP на образце', () => {
  test.use({ locale: 'ru-RU' });

  for (const locale of LOCALES) {
    test(`/${locale}/invite — главная с блоком RSVP, пункт меню ведёт к нему`, async ({ page }) => {
      const errors = collectErrors(page);
      await page.goto(`${DOLCE_URL}/${locale}/invite`);

      const block = page.locator('#rsvp');
      await expect(block).toBeInViewport();
      await expect(block.getByRole('heading', { level: 2 })).toHaveText(
        { ru: 'Вы будете с нами?', en: 'Will you join us?', hy: /.+/ }[locale],
      );
      // вымышленная семья образца: трое гостей и кнопка ответа
      await expect(block.getByRole('group')).toHaveCount(3);
      await expect(page.locator('nav a[href="#rsvp"]').first()).toBeAttached();
      expect(errors).toEqual([]);
    });
  }

  test('ответ на образце сохраняется без API', async ({ page }) => {
    const api: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/api/')) api.push(request.url());
    });
    await page.goto(`${DOLCE_URL}/ru#rsvp`);

    const block = page.locator('#rsvp');
    for (const name of ['Ольга Белова', 'Артём Белов']) {
      await block.getByRole('group', { name }).getByRole('radio', { name: 'С радостью!' }).check();
    }
    await block
      .getByRole('group', { name: /^Соня/ })
      .getByRole('radio', { name: 'Не получится' })
      .check();
    for (const select of await block.getByRole('combobox').all()) {
      await select.selectOption('vegetarian');
    }
    await block.getByRole('button', { name: /Подтвердить присутствие/ }).click();

    await expect(block.getByRole('heading', { name: 'Спасибо, ответ сохранён' })).toBeFocused();
    expect(api).toEqual([]);
  });

  test('одиночному гостю образца разрешён «+1»', async ({ page }) => {
    await page.goto(`${DOLCE_URL}/ru/samples/e8-p2-dfull-w2?rsvp=solo#rsvp`);

    const block = page.locator('#rsvp');
    await block.getByRole('radio', { name: 'С радостью!' }).check();
    await expect(block.getByRole('checkbox', { name: 'Приду со спутником (+1)' })).toBeVisible();
  });
});

test.describe('линия расписания', () => {
  test.use({ viewport: { width: 375, height: 800 } });

  test('рисуется по мере прокрутки: вверху не видна, посередине частично, внизу целиком', async ({
    page,
  }) => {
    await page.goto(`${DOLCE_URL}/ru`);
    await expect.poll(() => lineOffset(page)).toBeGreaterThan(0.95);

    const box = await page.locator('.draw').boundingBox();
    expect(box).not.toBeNull();
    await page.evaluate((top) => window.scrollTo(0, top), box!.y + box!.height * 0.45);
    await expect.poll(() => lineOffset(page), { timeout: 5000 }).toBeGreaterThan(0.05);
    expect(await lineOffset(page)).toBeLessThan(0.95);

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(() => lineOffset(page), { timeout: 5000 }).toBeLessThan(0.02);
  });

  test.describe('при prefers-reduced-motion', () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } });

    test('линия нарисована целиком сразу', async ({ page }) => {
      await page.goto(`${DOLCE_URL}/ru`);
      expect(await lineOffset(page)).toBe(0);
    });
  });

  test.describe('без JavaScript', () => {
    test.use({ javaScriptEnabled: false });

    test('линия целиком, все события и разделы в тексте', async ({ page }) => {
      await page.goto(`${DOLCE_URL}/ru`);
      expect(await lineOffset(page)).toBe(0);

      const text = await page.locator('main').innerText();
      for (const part of ['15:30', '16:00', '16:30', '17:30', '19:30', '20:00', '21:30', '23:00']) {
        expect(text).toContain(part);
      }
      for (const part of ['Dress code', 'Место проведения', 'Ci vediamo']) {
        expect(text).toContain(part);
      }
    });
  });
});

// Образец текстов (CONTENT_SOURCE=fixtures): плашка «Образец» и варианты наполнения для вёрстки
test('образец помечен плашкой; вариант с 12 событиями и 6 пожеланиями', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(`${DOLCE_URL}/ru/samples/e12-p3-dgrid-w6`);
  await expect(page.getByRole('note')).toHaveText(/Образец текстов/);
  await expect(page.locator('.sched-list ol > li')).toHaveCount(12);
  await expect(page.locator('ul.points > li')).toHaveCount(3);
  await expect(page.locator('.wishes-list > li')).toHaveCount(6);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  expect(errors).toEqual([]);
});

test('вариант без дресс-кода и пожеланий: разделов и пунктов меню нет', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${DOLCE_URL}/ru/samples/e1-p1-dempty-w0`);
  await expect(page.locator('.sched-list ol > li')).toHaveCount(1);
  await expect(page.locator('#dress-code')).toHaveCount(0);
  await expect(page.locator('#wishes')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Дресс-код' })).toHaveCount(0);
});
