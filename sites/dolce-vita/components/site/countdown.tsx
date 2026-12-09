'use client';

import { useEffect, useState } from 'react';
import type { PluralForms } from '@/content/types';
import { formatCount, timeLeft } from '@/lib/format';

// Обратный отсчёт считается в браузере после загрузки: без JavaScript остаётся только дата.
// После начала праздника отсчёт не показывается.
export function Countdown({
  startsAt,
  locale,
  days,
  hours,
}: {
  startsAt: string;
  locale: string;
  days: PluralForms;
  hours: PluralForms;
}) {
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    const target = Date.parse(startsAt);
    const update = () => {
      const left = timeLeft(Date.now(), target);
      // меньше часа до начала: «0 часов» не показываем
      setText(
        left && (left.days > 0 || left.hours > 0)
          ? [
              left.days > 0 ? formatCount(left.days, days, locale) : null,
              formatCount(left.hours, hours, locale),
            ]
              .filter(Boolean)
              .join(' ')
          : null,
      );
    };
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, [startsAt, locale, days, hours]);

  return text ? <span className="countdown">{text}</span> : null;
}
