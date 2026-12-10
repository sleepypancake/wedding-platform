import type { CSSProperties } from 'react';
import type { SiteContent } from '@/content';
import { ART, scheduleArt } from './art';
import { DrawnLine } from './drawn-line';
import { Eyebrow } from './eyebrow';
import { Illustration } from './illustration';

// 02 · Schedule: события шахматкой «картинка — текст», одна рисованная линия через весь список.
// Строки равной высоты (CSS), поэтому линия проходит по тем же местам при любой длине текста.
export function Schedule({ content }: { content: SiteContent }) {
  const { schedule } = content;
  return (
    <section id="schedule" className="section schedule" aria-labelledby="schedule-title">
      <div className="inner schedule-head">
        <Eyebrow>{schedule.eyebrow}</Eyebrow>
        <h2 id="schedule-title" className="title">
          {schedule.title}
        </h2>
        <p className="body-text">{schedule.intro}</p>
      </div>
      <div className="sched-list">
        <DrawnLine />
        <ol>
          {schedule.items.map((item, index) => {
            const name = scheduleArt(index);
            const art = ART[name];
            return (
              <li
                key={`${item.time}-${index}`}
                className="ev"
                style={{ '--art-w': `${art.width}px` } as CSSProperties}
              >
                <div className="ev-text">
                  <p className="ev-time">
                    <time dateTime={item.time}>{item.time}</time>
                  </p>
                  <div className="ev-body">
                    <h3 className="ev-title">{item.title}</h3>
                    <p className="ev-desc">{item.text}</p>
                  </div>
                </div>
                <Illustration name={name} className="ev-art" />
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
