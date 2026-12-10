import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { contentFor } from '@/content';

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

describe('SiteNav', () => {
  it('галерея включена: в меню есть «Фото» с адресом на языке страницы', () => {
    render(<SiteNav locale="en" content={contentFor('en')} />);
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

  it('подписи меню берутся из текстов языка', () => {
    render(<SiteNav locale="hy" content={contentFor('hy')} />);
    const nav = screen.getByRole('navigation', { name: contentFor('hy').nav.label });
    expect(
      within(nav).getByRole('link', { name: contentFor('hy').nav.schedule }),
    ).toBeInTheDocument();
  });
});
