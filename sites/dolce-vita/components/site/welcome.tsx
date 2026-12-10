/* eslint-disable @next/next/no-img-element -- готовые статичные файлы в public/art (ADR-05) */

import type { SiteUi } from '@/content/ui';
import { formatEventDate } from '@/lib/format';
import type { SiteData } from '@/lib/site-data';
import { Countdown } from './countdown';

// 01 · Welcome: фон у озера, герб, имена, дата и девиз. Дата — из свадьбы (ADR-01 site-content)
export function Welcome({ data, ui }: { data: SiteData; ui: SiteUi }) {
  const { welcome } = data.content;
  const tagline = [welcome.taglineFirst, welcome.taglineSecond].filter((line) => line !== '');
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
            <p className="eyebrow">{ui.welcome.eyebrow}</p>
            <h1 id="names" className="welcome-names">
              <span>{welcome.nameFirst}</span>{' '}
              <span>
                {ui.and} {welcome.nameSecond}
              </span>
            </h1>
            {data.eventDate ? (
              <p className="welcome-date">
                <time dateTime={data.eventDate}>
                  {formatEventDate(data.eventDate, data.locale, { timezone: data.timezone })}
                </time>
                <Countdown
                  startsAt={data.eventDate}
                  locale={data.locale}
                  days={ui.countdown.days}
                  hours={ui.countdown.hours}
                />
              </p>
            ) : null}
          </div>
        </div>
        {tagline.length > 0 ? (
          <div className="welcome-tagline">
            <div className="inner">
              <p>
                {tagline.map((line, index) => (
                  <span key={index}>
                    {index > 0 ? ' ' : null}
                    {line}
                  </span>
                ))}
              </p>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
