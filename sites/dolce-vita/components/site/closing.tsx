import type { SiteUi } from '@/content/ui';
import { Illustration } from './illustration';

// Бокалы и две строки перед финалом: часть дизайна, в коде на всех языках
export function Closing({ ui }: { ui: SiteUi }) {
  return (
    <div className="inner closing-row">
      <div className="closing closing-wide">
        <Illustration name="glasses" className="glasses" />
        <p className="italic">
          {ui.closing.first} {ui.closing.second}
        </p>
      </div>
    </div>
  );
}
