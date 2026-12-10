import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { uiFor } from '@/content';

const config = vi.hoisted(() => ({
  siteConfig: {
    locales: ['ru', 'en', 'hy'],
    mainLocale: 'ru',
    features: { rsvp: false, gallery: true },
  },
}));
vi.mock('@/site.config', () => config);
vi.mock('next/navigation', () => ({ notFound: vi.fn() }));

import { SiteNav } from './site-nav';

const ALL = ['schedule', 'location', 'dressCode', 'wishes'] as const;
const LOCALES = ['ru', 'en', 'hy'] as const;

describe('SiteNav', () => {
  it('галерея включена: в меню есть «Фото» с адресом на языке страницы', () => {
    render(<SiteNav locale="en" locales={LOCALES} sections={ALL} ui={uiFor('en')} />);
    const nav = screen.getByRole('navigation', { name: 'Page sections' });
    expect(within(nav).getByRole('link', { name: 'Photos' })).toHaveAttribute(
      'href',
      '/en/gallery',
    );
    expect(within(nav).getByRole('link', { name: 'Schedule' })).toHaveAttribute(
      'href',
      '#schedule',
    );
  });

  it('подписи меню берутся из текстов интерфейса языка', () => {
    const ui = uiFor('hy');
    render(<SiteNav locale="hy" locales={LOCALES} sections={ALL} ui={ui} />);
    const nav = screen.getByRole('navigation', { name: ui.nav.label });
    expect(within(nav).getByRole('link', { name: ui.nav.schedule })).toBeInTheDocument();
  });

  it('скрытых разделов нет в меню', () => {
    const ui = uiFor('ru');
    render(<SiteNav locale="ru" locales={LOCALES} sections={['schedule', 'location']} ui={ui} />);
    const nav = screen.getByRole('navigation', { name: ui.nav.label });
    expect(within(nav).queryByRole('link', { name: ui.nav.dressCode })).toBeNull();
    expect(within(nav).queryByRole('link', { name: ui.nav.wishes })).toBeNull();
  });

  it('один язык наполнения: переключателя языка нет', () => {
    const ui = uiFor('ru');
    render(<SiteNav locale="ru" locales={['ru']} sections={ALL} ui={ui} />);
    expect(screen.queryByRole('navigation', { name: ui.languageLabel })).toBeNull();
  });
});
