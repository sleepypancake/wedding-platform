import type { SiteContent } from '@/content';
import { Eyebrow } from './eyebrow';
import { Illustration } from './illustration';

// 04 · Dress code: палитра, «для неё», «для него», пожелания и бокалы
export function DressCode({ content }: { content: SiteContent }) {
  const { dressCode } = content;
  return (
    <section id="dress-code" className="section" aria-labelledby="dress-title">
      <div className="inner dress-grid">
        <div className="stack">
          <Eyebrow>{dressCode.eyebrow}</Eyebrow>
          <h2 id="dress-title" className="title">
            {dressCode.title}
          </h2>
          <p className="subtitle subtitle-small">{dressCode.subtitle}</p>
          <p className="body-text">{dressCode.text}</p>
          <Illustration name="palette" className="palette" />
        </div>
        <div className="stack dress-strips">
          <h3 className="italic">{dressCode.forHer}</h3>
          <Illustration name="dresses" className="art-strip" />
          <h3 className="italic">{dressCode.forHim}</h3>
          <Illustration name="suits" className="art-strip" />
        </div>
      </div>
      <div className="inner closing-row">
        <div className="closing closing-wide">
          <div className="wishes">
            <h3 className="subtitle subtitle-small">{dressCode.wishesTitle}</h3>
            <p className="body-text">{dressCode.wishes}</p>
          </div>
          <Illustration name="glasses" className="glasses" />
          <p className="italic">
            {dressCode.closingFirst} {dressCode.closingSecond}
          </p>
        </div>
      </div>
    </section>
  );
}
