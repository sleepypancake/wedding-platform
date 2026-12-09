/* eslint-disable @next/next/no-img-element -- готовые статичные файлы в public/art (ADR-05) */

import type { SiteContent } from '@/content';
import { event } from '@/content';
import { formatEventDate } from '@/lib/format';
import type { SiteLocale } from '@/site.config';
import { Countdown } from './countdown';

// 01 · Welcome: фон у озера, герб, имена, дата и девиз
export function Welcome({ locale, content }: { locale: SiteLocale; content: SiteContent }) {
  const { welcome } = content;
  return (
    <section id="start" className="welcome" aria-labelledby="names">
      <div className="welcome-frame">
        <div className="welcome-scene">
          <img
            className="welcome-bg"
            src="/art/welcome.webp"
            width={1024}
            height={1536}
            alt=""
            fetchPriority="high"
            decoding="async"
          />
          <img
            className="welcome-fade"
            src="/art/fade.svg"
            width={685}
            height={1120}
            alt=""
            decoding="async"
          />
        </div>
        <img
          className="welcome-crest"
          src="/art/crest-245.webp"
          srcSet="/art/crest-245.webp 245w, /art/crest-490.webp 490w"
          sizes="(min-width: 60rem) 14rem, 245px"
          width={245}
          height={254}
          alt=""
          fetchPriority="high"
          decoding="async"
        />
        <div className="welcome-copy">
          <div className="inner">
            <p className="eyebrow">{welcome.eyebrow}</p>
            <h1 id="names" className="welcome-names">
              <span>{welcome.nameFirst}</span> <span>{welcome.nameSecond}</span>
            </h1>
            <p className="welcome-date">
              <time dateTime={event.startsAt}>{formatEventDate(event.startsAt, locale)}</time>
              <Countdown
                startsAt={event.startsAt}
                locale={locale}
                days={content.countdown.days}
                hours={content.countdown.hours}
              />
            </p>
          </div>
        </div>
        <div className="welcome-tagline">
          <div className="inner">
            <p>
              <span>{welcome.taglineFirst}</span> <span>{welcome.taglineSecond}</span>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
