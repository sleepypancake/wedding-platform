import type { CSSProperties } from 'react';
import type { SiteUi } from '@/content/ui';
import type { SiteData } from '@/lib/site-data';
import { ART, EMPTY_ART_WIDTH } from './art';
import { DrawnLine } from './drawn-line';
import { Eyebrow } from './eyebrow';
import { Illustration } from './illustration';

// 02 · Schedule: события шахматкой «картинка — текст», одна рисованная линия через весь список.
// Событий от 1 до 15 (ADR-01 site-content): строки равной высоты (CSS), линия строится по их
// числу. Картинка — из набора дизайна; без картинки строка держит пустое место той же ширины.
export function Schedule({ data, ui, eyebrow }: { data: SiteData; ui: SiteUi; eyebrow: string }) {
  const { schedule } = data.content;
  return (
    <section id="schedule" className="section schedule" aria-labelledby="schedule-title">
      <div className="inner schedule-head">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h2 id="schedule-title" className="title">
          {ui.schedule.title}
        </h2>
        {schedule.intro ? <p className="body-text">{schedule.intro}</p> : null}
      </div>
      <div className="sched-list">
        <DrawnLine rows={schedule.events.length} />
        <ol>
          {schedule.events.map((event) => {
            const art = event.illustration ? ART[event.illustration] : null;
            return (
              <li
                key={event.id}
                className={art ? 'ev' : 'ev ev-noart'}
                style={{ '--art-w': `${art?.width ?? EMPTY_ART_WIDTH}px` } as CSSProperties}
              >
                <div className="ev-text">
                  {event.time ? (
                    <p className="ev-time">
                      <time dateTime={event.time}>{event.time}</time>
                    </p>
                  ) : null}
                  <div className="ev-body">
                    <h3 className="ev-title">{event.title}</h3>
                    {event.text ? <p className="ev-desc">{event.text}</p> : null}
                  </div>
                </div>
                {event.illustration ? (
                  <Illustration name={event.illustration} className="ev-art" />
                ) : (
                  <span className="ev-art ev-art-empty" aria-hidden="true" />
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
