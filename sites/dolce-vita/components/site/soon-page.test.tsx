import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { uiFor } from '@/content';
import { SoonPage } from './soon-page';

describe('SoonPage', () => {
  it.each(['ru', 'en', 'hy'] as const)('%s: общая фраза без имён, дат и ссылок', (locale) => {
    const { container } = render(<SoonPage locale={locale} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(uiFor(locale).soon.title);
    expect(container.textContent).not.toMatch(/Анна|Михаил|2027|\d{2}:\d{2}/);
    expect(container.querySelectorAll('a')).toHaveLength(0);
  });

  it('устаревшая ссылка предпросмотра — своя подпись', () => {
    render(<SoonPage locale="ru" variant="previewExpired" />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      uiFor('ru').previewExpired.title,
    );
  });
});
