import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { uiFor } from '@/content';
import { parseSample } from '@/content/fixtures';
import { sampleSiteData, type SiteData } from '@/lib/site-data';
import { Location } from './location';
import { SitePage } from './site-page';

// флаги выключены независимо от настоящего site.config.ts (когда владелица включит галерею,
// тест «ссылки Фото нет» не должен падать)
const features = vi.hoisted(() => ({ rsvp: false, gallery: false }));
vi.mock('@/site.config', () => ({
  siteConfig: {
    locales: ['ru', 'en', 'hy'],
    mainLocale: 'ru',
    features,
  },
}));

// линия расписания читает прокрутку: в этих тестах она не нужна
vi.mock('./drawn-line', () => ({ DrawnLine: () => <div data-testid="line" /> }));

afterEach(() => {
  vi.unstubAllGlobals();
  features.rsvp = false;
});

const sample = (value: string) => parseSample(value)!;
const ru = uiFor('ru');

const published = (data: SiteData): SiteData => ({ ...data, mode: 'published' });

describe('SitePage', () => {
  it('рисует разделы макета: заголовки — из интерфейса, имена — из наполнения', () => {
    render(<SitePage data={sampleSiteData('ru')} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Анна и Михаил' })).toBeInTheDocument();
    for (const title of [
      ru.schedule.title,
      ru.location.title,
      ru.dressCode.title,
      ru.wishes.title,
    ]) {
      expect(screen.getByRole('heading', { level: 2, name: title })).toBeInTheDocument();
    }
    expect(screen.getByRole('heading', { level: 2, name: /Ci vediamo/ })).toBeInTheDocument();
    expect(screen.getByText(ru.welcome.eyebrow)).toBeInTheDocument();
    expect(screen.getByText(ru.closing.first, { exact: false })).toBeInTheDocument();
  });

  it('номера над заголовками идут по видимым разделам', () => {
    render(<SitePage data={sampleSiteData('ru')} />);
    for (const label of [
      '01 / IL PROGRAMMA',
      '02 / IL LUOGO',
      '03 / LO STILE',
      '04 / I DESIDERI',
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it('расписание — упорядоченный список событий со временем', () => {
    render(<SitePage data={sampleSiteData('ru')} />);
    const items = within(document.querySelector('.sched-list ol') as HTMLElement).getAllByRole(
      'listitem',
    );
    expect(items).toHaveLength(8);
    expect(within(items[0]!).getByText('15:30').tagName).toBe('TIME');
    expect(within(items[1]!).getByText('16:00')).toBeInTheDocument();
  });

  it.each([1, 12, 15])('событий %i — столько же строк расписания', (events) => {
    render(<SitePage data={sampleSiteData('ru', sample(`e${events}-p1-dfull-w0`))} />);
    expect(document.querySelectorAll('.sched-list ol > li')).toHaveLength(events);
  });

  it('пустые дресс-код и пожелания скрыты вместе с пунктами меню, номера без пропусков', () => {
    render(<SitePage data={sampleSiteData('ru', sample('e4-p1-dempty-w0'))} />);
    expect(screen.queryByRole('heading', { level: 2, name: ru.dressCode.title })).toBeNull();
    expect(screen.queryByRole('heading', { level: 2, name: ru.wishes.title })).toBeNull();
    expect(screen.queryByRole('link', { name: ru.nav.dressCode })).toBeNull();
    expect(screen.queryByRole('link', { name: ru.nav.wishes })).toBeNull();
    expect(screen.getByText('02 / IL LUOGO')).toBeInTheDocument();
    expect(screen.queryByText(/LO STILE/)).toBeNull();
  });

  it('пожелания: столько блоков, сколько задано', () => {
    render(<SitePage data={sampleSiteData('ru', sample('e8-p2-dfull-w6'))} />);
    expect(document.querySelectorAll('.wishes-list > li')).toHaveLength(6);
  });

  it('дресс-код только текстом: без фото и без колонки референсов', () => {
    render(<SitePage data={sampleSiteData('ru', sample('e8-p2-dtext-w0'))} />);
    const section = document.getElementById('dress-code')!;
    expect(section.querySelectorAll('img')).toHaveLength(0);
    expect(section.querySelector('.dress-single')).not.toBeNull();
  });

  it('рисунки — украшения с пустым alt и размерами; фото наполнения подписаны', () => {
    render(<SitePage data={sampleSiteData('ru')} />);
    const images = Array.from(document.querySelectorAll('img'));
    expect(images.length).toBeGreaterThan(10);
    for (const image of images) {
      const src = image.getAttribute('src') ?? '';
      const decorative = image.getAttribute('alt') === '';
      if (decorative) {
        expect(image, src).toHaveAttribute('width');
        expect(image, src).toHaveAttribute('height');
      } else {
        expect(image.getAttribute('alt')!.trim(), src).not.toBe('');
      }
    }
    expect(screen.getByRole('img', { name: ru.dressCode.paletteAlt })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: ru.dressCode.forHerAlt(1) })).toBeInTheDocument();
  });

  it('первый экран: дата в <time> с машинным значением, в часовом поясе места', () => {
    render(<SitePage data={sampleSiteData('en')} />);
    const date = screen.getByText('02  /  06  /  2027', { normalizer: (text) => text });
    expect(date.tagName).toBe('TIME');
    expect(date).toHaveAttribute('datetime', '2027-06-02T12:00:00.000Z');
  });

  it('без даты свадьбы нет ни даты, ни отсчёта', () => {
    render(<SitePage data={{ ...sampleSiteData('ru'), eventDate: null }} />);
    expect(document.querySelector('.welcome time')).toBeNull();
  });

  it('якорные ссылки меню ведут на существующие разделы', () => {
    render(<SitePage data={sampleSiteData('ru')} />);
    const nav = screen.getByRole('navigation', { name: ru.nav.label });
    for (const link of within(nav).getAllByRole('link')) {
      const id = link.getAttribute('href')?.slice(1) ?? '';
      expect(document.getElementById(id), id).not.toBeNull();
    }
  });

  it('галерея выключена: ссылки «Фото» нет ни в меню, ни в подвале', () => {
    render(<SitePage data={sampleSiteData('ru')} />);
    expect(screen.queryByRole('link', { name: 'Фото' })).toBeNull();
  });

  it('образец помечен плашкой, опубликованный сайт — нет', () => {
    const { unmount } = render(<SitePage data={sampleSiteData('ru')} />);
    expect(screen.getByRole('note')).toHaveTextContent(ru.badges.sample);
    unmount();
    render(<SitePage data={published(sampleSiteData('ru'))} />);
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('предпросмотр помечен своей плашкой', () => {
    render(<SitePage data={{ ...sampleSiteData('ru'), mode: 'preview' }} />);
    expect(screen.getByRole('note')).toHaveTextContent(ru.badges.preview);
  });

  it('опубликованный сайт: hreflang-ссылки на языки наполнения и x-default', () => {
    render(<SitePage data={{ ...published(sampleSiteData('hy')), locales: ['ru', 'hy'] }} />);
    const links = Array.from(document.querySelectorAll('link[rel="alternate"]')).map((link) => [
      link.getAttribute('hreflang'),
      link.getAttribute('href'),
    ]);
    expect(links).toEqual([
      ['ru', '/ru'],
      ['hy', '/hy'],
      ['x-default', '/'],
    ]);
  });

  it.each(['ru', 'en', 'hy'] as const)('%s: страница рисуется целиком', (locale) => {
    const data = sampleSiteData(locale);
    render(<SitePage data={data} />);
    expect(screen.getByText(data.content.welcome.nameFirst)).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: uiFor(locale).schedule.title }),
    ).toBeInTheDocument();
  });
});

describe('Location', () => {
  const view = (value: string) => {
    const data = sampleSiteData('ru', sample(value));
    render(<Location data={data} ui={ru} eyebrow="02 / IL LUOGO" />);
    return data;
  };

  it('одна точка — раскладка макета в две колонки', () => {
    view('e8-p1-dfull-w0');
    expect(document.querySelector('.location-grid')).not.toBeNull();
    expect(document.querySelector('ul.points')).toBeNull();
  });

  it.each([2, 3, 4])('точек %i — столько же карточек списком', (points) => {
    view(`e8-p${points}-dfull-w0`);
    const list = document.querySelector('ul.points') as HTMLElement;
    expect(list).toHaveAttribute('data-count', String(points));
    expect(within(list).getAllByRole('listitem')).toHaveLength(points);
  });

  it('ссылки карты и маршрута открываются в новой вкладке без доступа к странице', () => {
    view('e8-p1-dfull-w0');
    const link = screen.getByRole('link', { name: new RegExp(ru.location.routeButton) });
    expect(link).toHaveAttribute('href', 'https://example.test/route');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('у точки без ссылок нет кнопок', () => {
    const data = sampleSiteData('ru', sample('e8-p1-dfull-w0'));
    const point = { ...data.content.location.points[0]!, mapUrl: '', routeUrl: '' };
    render(
      <Location
        data={{
          ...data,
          content: { ...data.content, location: { ...data.content.location, points: [point] } },
        }}
        ui={ru}
        eyebrow="02 / IL LUOGO"
      />,
    );
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('фото точки подписано её названием, без фото — рисованная карта', () => {
    const data = view('e8-p3-dfull-w0');
    const withPhoto = data.content.location.points[2]!;
    expect(screen.getByRole('img', { name: withPhoto.name })).toBeInTheDocument();
    expect(document.querySelectorAll('.point .map-placeholder, .point svg').length).toBeGreaterThan(
      0,
    );
  });
});

describe('SitePage: блок RSVP (план rsvp-site)', () => {
  it('выключен флагом — ни раздела, ни пункта меню', () => {
    render(<SitePage data={sampleSiteData('ru')} />);
    expect(screen.queryByRole('heading', { name: ru.rsvp.title })).toBeNull();
    expect(screen.queryByRole('link', { name: ru.nav.rsvp })).toBeNull();
  });

  it('включён — раздел после пожеланий со своим номером и пунктом меню', () => {
    features.rsvp = true;
    render(<SitePage data={sampleSiteData('ru')} />);

    expect(screen.getByRole('heading', { level: 2, name: ru.rsvp.title })).toBeInTheDocument();
    expect(screen.getByText('05 / RSVP')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: ru.nav.rsvp })).toHaveAttribute('href', '#rsvp');
  });

  it('номер идёт по видимым разделам: без пожеланий — 04', () => {
    features.rsvp = true;
    render(<SitePage data={sampleSiteData('ru', sample('e3-p1-dfull-w0'))} />);
    expect(screen.getByText('04 / RSVP')).toBeInTheDocument();
  });

  it('образец показывает вымышленную семью; опубликованный сайт без ссылки — текст про ссылку', async () => {
    features.rsvp = true;
    const { unmount } = render(<SitePage data={sampleSiteData('ru')} />);
    expect(await screen.findByText('Семья Беловых, мы ждём вас!')).toBeInTheDocument();
    unmount();

    render(<SitePage data={published(sampleSiteData('ru'))} />);
    expect(
      await screen.findByText('Ответить можно по личной ссылке из приглашения.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Семья Беловых, мы ждём вас!')).toBeNull();
  });

  it('состояние образца из адреса проверки вёрстки', async () => {
    features.rsvp = true;
    render(<SitePage data={sampleSiteData('en')} rsvpState="closed" />);
    expect(await screen.findByText(/The reply deadline has passed/)).toHaveAttribute(
      'role',
      'note',
    );
  });
});
