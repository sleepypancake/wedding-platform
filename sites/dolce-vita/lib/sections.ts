import type { DolceVitaContent } from '@wedding/contracts';
import { EYEBROWS, type SiteUi } from '@/content/ui';
import { isFeatureEnabled } from '@/lib/features';

// Разделы страницы, у которых есть номер и пункт меню. Пустые необязательные разделы
// скрываются вместе с пунктом меню (ADR-01 плана site-content).
export type SectionKey = keyof typeof EYEBROWS;

export const hasDressCode = ({ dressCode }: DolceVitaContent): boolean =>
  dressCode.mood.trim() !== '' ||
  dressCode.text.trim() !== '' ||
  dressCode.palette !== null ||
  dressCode.forHer.length > 0 ||
  dressCode.forHim.length > 0;

export const hasWishes = ({ wishes }: DolceVitaContent): boolean =>
  wishes.items.some((item) => item.text.trim() !== '' || item.title.trim() !== '');

export function visibleSections(content: DolceVitaContent): SectionKey[] {
  return [
    'schedule',
    'location',
    ...(hasDressCode(content) ? (['dressCode'] as const) : []),
    ...(hasWishes(content) ? (['wishes'] as const) : []),
    // ответ гостя — включаемая часть сайта (site.config.ts, план rsvp-site)
    ...(isFeatureEnabled('rsvp') ? (['rsvp'] as const) : []),
  ];
}

// «03 / LO STILE»: номер — по видимым разделам, без пропусков
export function eyebrowOf(sections: readonly SectionKey[], key: SectionKey): string {
  return `${String(sections.indexOf(key) + 1).padStart(2, '0')} / ${EYEBROWS[key]}`;
}

// «Анна и Михаил»: подпись финала и запасной заголовок страницы
export const coupleNames = ({ welcome }: DolceVitaContent, ui: SiteUi): string =>
  [welcome.nameFirst, welcome.nameSecond].filter((name) => name.trim() !== '').join(` ${ui.and} `);
