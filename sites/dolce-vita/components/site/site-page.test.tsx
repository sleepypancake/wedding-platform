import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { contentFor } from '@/content';
import { Location } from './location';
import { SitePage } from './site-page';

// флаги выключены независимо от настоящего site.config.ts (когда владелица включит галерею,
// тест «ссылки Фото нет» не должен падать)
vi.mock('@/site.config', () => ({
  siteConfig: {
    locales: ['ru', 'en', 'hy'],
    mainLocale: 'ru',
    features: { rsvp: false, gallery: false },
  },
}));

// линия расписания читает прокрутку: в этих тестах она не нужна
vi.mock('./drawn-line', () => ({ DrawnLine: () => <div data-testid="line" /> }));

afterEach(() => vi.unstubAllGlobals());

describe('SitePage', () => {
  it('рисует разделы макета из текстов языка', () => {
    const ru = contentFor('ru');
    render(<SitePage locale="ru" />);

    expect(screen.getByRole('heading', { level: 1, name: 'Анна и Михаил' })).toBeInTheDocument();
    for (const title of [ru.schedule.title, ru.location.title, ru.dressCode.title]) {
      expect(screen.getByRole('heading', { level: 2, name: title })).toBeInTheDocument();
    }
    expect(screen.getByRole('heading', { level: 2, name: /Ci vediamo/ })).toBeInTheDocument();
    expect(screen.getByText(ru.welcome.eyebrow)).toBeInTheDocument();
    expect(screen.getByText(ru.schedule.eyebrow)).toBeInTheDocument();
    expect(screen.getByText(ru.dressCode.closingFirst, { exact: false })).toBeInTheDocument();
  });

  it('расписание — упорядоченный список из восьми событий со временем', () => {
    render(<SitePage locale="ru" />);
    const items = within(document.querySelector('.sched-list ol') as HTMLElement).getAllByRole(
      'listitem',
    );
    expect(items).toHaveLength(8);
    expect(within(items[0]!).getByText('15:30').tagName).toBe('TIME');
    expect(within(items[1]!).getByText('16:00')).toBeInTheDocument();
  });

  it('картинки — украшения с пустым alt, у каждой заданы размеры', () => {
    render(<SitePage locale="ru" />);
    const images = Array.from(document.querySelectorAll('img'));
    expect(images.length).toBeGreaterThan(10);
    for (const image of images) {
      expect(image).toHaveAttribute('alt', '');
      expect(image).toHaveAttribute('width');
      expect(image).toHaveAttribute('height');
    }
  });

  it('первый экран: дата в <time> с машинным значением', () => {
    render(<SitePage locale="en" />);
    const date = screen.getByText('02  /  06  /  2027', { normalizer: (text) => text });
    expect(date.tagName).toBe('TIME');
    expect(date).toHaveAttribute('datetime', '2027-06-02T16:00:00+04:00');
  });

  it('якорные ссылки меню ведут на существующие разделы', () => {
    render(<SitePage locale="ru" />);
    const nav = screen.getByRole('navigation', { name: contentFor('ru').nav.label });
    for (const link of within(nav).getAllByRole('link')) {
      const id = link.getAttribute('href')?.slice(1) ?? '';
      expect(document.getElementById(id), id).not.toBeNull();
    }
  });

  it('галерея выключена: ссылки «Фото» нет ни в меню, ни в подвале', () => {
    render(<SitePage locale="ru" />);
    expect(screen.queryByRole('link', { name: 'Фото' })).toBeNull();
  });

  it('hreflang-ссылки на все языки и x-default', () => {
    render(<SitePage locale="hy" />);
    const links = Array.from(document.querySelectorAll('link[rel="alternate"]')).map((link) => [
      link.getAttribute('hreflang'),
      link.getAttribute('href'),
    ]);
    expect(links).toEqual([
      ['ru', '/ru'],
      ['en', '/en'],
      ['hy', '/hy'],
      ['x-default', '/'],
    ]);
  });

  it.each(['ru', 'en', 'hy'] as const)('%s: страница рисуется целиком', (locale) => {
    render(<SitePage locale={locale} />);
    const content = contentFor(locale);
    expect(screen.getByText(content.welcome.nameFirst)).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: content.schedule.title }),
    ).toBeInTheDocument();
  });
});

describe('Location', () => {
  const content = contentFor('ru');

  it('ссылка маршрута есть, если адрес задан', () => {
    render(<Location content={content} routeUrl="https://example.test/route" />);
    const link = screen.getByRole('link', { name: /Построить маршрут/ });
    expect(link).toHaveAttribute('href', 'https://example.test/route');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('без адреса кнопка маршрута недоступна и не ссылка', () => {
    render(<Location content={content} routeUrl={null} />);
    expect(screen.queryByRole('link', { name: /Построить маршрут/ })).toBeNull();
    expect(screen.getByText(/Построить маршрут/).closest('[aria-disabled="true"]')).not.toBeNull();
  });

  it('абзац ссылается на площадку, блока «Где остановиться» нет (его нет в макете)', () => {
    render(<Location content={content} />);
    expect(screen.getByRole('link', { name: content.location.venue.link })).toHaveAttribute(
      'href',
      expect.stringContaining('yandex.com/maps'),
    );
    expect(screen.queryByText(/остановиться/i)).toBeNull();
  });
});
