import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { contentFor } from '@/content';
import { Countdown } from './countdown';

const STARTS_AT = '2027-06-12T16:00:00+04:00';
const target = Date.parse(STARTS_AT);
const { days, hours } = contentFor('ru').countdown;

const view = () => <Countdown startsAt={STARTS_AT} locale="ru" days={days} hours={hours} />;

describe('Countdown', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('до даты показывает дни и часы с нужными формами слов', () => {
    vi.setSystemTime(target - (176 * 24 + 12) * 3_600_000 - 60_000);
    render(view());
    expect(screen.getByText('176 дней 12 часов')).toBeInTheDocument();
  });

  it('обновляется каждую минуту', () => {
    vi.setSystemTime(target - 90 * 60_000);
    render(view());
    expect(screen.getByText('1 час')).toBeInTheDocument();

    act(() => {
      vi.setSystemTime(target - 30 * 60_000);
      vi.advanceTimersByTime(60_000);
    });
    // меньше часа до начала: отсчёт («0 часов») не показывается
    expect(screen.queryByText(/час/)).toBeNull();
  });

  it('в последний день показывает только часы', () => {
    vi.setSystemTime(target - 5 * 3_600_000 + 1000);
    render(view());
    expect(screen.getByText('4 часа')).toBeInTheDocument();
  });

  it('после начала праздника ничего не показывает', () => {
    vi.setSystemTime(target + 1000);
    const { container } = render(view());
    expect(container).toBeEmptyDOMElement();
  });
});
