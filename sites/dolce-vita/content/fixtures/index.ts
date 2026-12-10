import type { SectionDraft, SectionTexts } from '@wedding/contracts';
import type { SiteLocale } from '@/site.config';
import { en } from './en';
import { hy } from './hy';
import { ru } from './ru';
import { FIXTURE_IDS, FIXTURE_SHARED } from './shared';

export { FIXTURE_EVENT, FIXTURE_IDS, FIXTURE_MEDIA } from './shared';

type Texts = Record<string, Record<string, unknown>>;
const TEXTS: Record<SiteLocale, Texts> = { ru, en, hy };
const LOCALES = Object.keys(TEXTS) as SiteLocale[];

// Варианты образца для проверки вёрстки (этап 3 плана site-content): число событий, точек,
// пожеланий и полнота дресс-кода. Обычный образец — как в макете.
export interface FixtureSample {
  events: number;
  points: number;
  dress: 'full' | 'grid' | 'text' | 'empty';
  wishes: number;
}

export const DEFAULT_SAMPLE: FixtureSample = { events: 8, points: 2, dress: 'full', wishes: 2 };

const SAMPLE = /^e(\d{1,2})-p(\d)-d(full|grid|text|empty)-w(\d)$/;

// «e12-p3-dgrid-w6» → вариант; что вне пределов схемы — null
export function parseSample(value: string): FixtureSample | null {
  const match = SAMPLE.exec(value);
  if (!match) return null;
  const sample = {
    events: Number(match[1]),
    points: Number(match[2]),
    dress: match[3] as FixtureSample['dress'],
    wishes: Number(match[4]),
  };
  const ok =
    sample.events >= 1 &&
    sample.events <= 15 &&
    sample.points >= 1 &&
    sample.points <= 4 &&
    sample.wishes <= 6;
  return ok ? sample : null;
}

// id дополнительных блоков образца: устойчивые, по номеру
const extraId = (kind: number, index: number) =>
  `6f1c0a52-${String(kind * 1000 + index).padStart(4, '0')}-4c00-8000-${String(index).padStart(12, '0')}`;

const cycle = <T>(list: readonly T[], index: number) => list[index % list.length]!;

const time = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

// Дополнительные точки образца (вымышленные)
const EXTRA_POINTS: Record<SiteLocale, { name: string; description: string }[]> = {
  ru: [
    { name: 'Фотопрогулка', description: 'После церемонии гуляем у воды и фотографируемся' },
    { name: 'Гостиница для гостей', description: 'Номера для гостей забронированы до утра' },
  ],
  en: [
    {
      name: 'Photo walk',
      description: 'After the ceremony we stroll by the water and take photos',
    },
    { name: 'Guest hotel', description: 'Rooms for our guests are booked until morning' },
  ],
  hy: [
    { name: 'Լուսանկարչական զբոսանք', description: 'Արարողությունից հետո զբոսնում ենք ջրի մոտ' },
    { name: 'Հյուրանոց հյուրերի համար', description: 'Սենյակները ամրագրված են մինչև առավոտ' },
  ],
};

function events(count: number) {
  const base = FIXTURE_SHARED.schedule.events;
  if (count === base.length) return { list: [...base], source: base.map((item) => item.id) };
  // время — по порядку с 11:00, шаг не больше полутора часов
  const step = Math.min(90, Math.floor((12 * 60) / Math.max(count - 1, 1)));
  const list = Array.from({ length: count }, (_, index) => {
    const from = cycle(base, index);
    return {
      id: index < base.length ? from.id : extraId(1, index),
      time: time(11 * 60 + index * step),
      // третья строка без картинки: как выглядит событие «без картинки»
      illustration: index === 2 ? null : from.illustration,
    };
  });
  return { list, source: list.map((_, index) => cycle(base, index).id) };
}

// Наполнение образца в форме хранения (ADR-02) — тот же путь, что у опубликованного снимка
export function fixtureSections(
  sample: FixtureSample = DEFAULT_SAMPLE,
): Record<string, SectionDraft> {
  const schedule = events(sample.events);
  const points = Array.from({ length: sample.points }, (_, index) =>
    index < FIXTURE_SHARED.location.points.length
      ? { ...FIXTURE_SHARED.location.points[index]! }
      : {
          id: extraId(2, index),
          routeUrl: 'https://example.test/route',
          ...(index === 2 ? { photo: FIXTURE_IDS.media.church } : {}),
        },
  );
  const wishes = Array.from({ length: sample.wishes }, (_, index) =>
    index < FIXTURE_IDS.wishes.length ? FIXTURE_IDS.wishes[index]! : extraId(3, index),
  );
  const media = FIXTURE_IDS.media;
  const dressCode = {
    full: FIXTURE_SHARED.dressCode,
    grid: {
      palette: media.palette,
      forHer: [
        media.dresses,
        media.hydrangea,
        media.bouquet,
        media.bow,
        media.lemons,
        media.flutes,
      ],
      forHim: [media.suits, media.bow, media.lemons],
    },
    text: {},
    empty: {},
  }[sample.dress];

  const translations = (
    key: string,
    build: (texts: Texts, locale: SiteLocale) => unknown,
  ): Record<string, SectionTexts> =>
    Object.fromEntries(
      LOCALES.map((locale) => [locale, (build(TEXTS[locale], locale) ?? {}) as SectionTexts]),
    );

  return {
    welcome: { content: {}, translations: translations('welcome', (texts) => texts.welcome) },
    schedule: {
      content: { events: schedule.list },
      translations: translations('schedule', (texts) => {
        const byId = texts.schedule!.events as Record<string, unknown>;
        return {
          intro: texts.schedule!.intro,
          events: Object.fromEntries(
            schedule.list.map((item, index) => [item.id, byId[schedule.source[index]!]]),
          ),
        };
      }),
    },
    location: {
      content: { points },
      translations: translations('location', (texts, locale) => {
        const byId = texts.location!.points as Record<string, unknown>;
        return {
          intro: texts.location!.intro,
          points: Object.fromEntries(
            points.map((point, index) => [
              point.id,
              byId[point.id] ?? EXTRA_POINTS[locale][(index - 2) % EXTRA_POINTS[locale].length],
            ]),
          ),
        };
      }),
    },
    dressCode: {
      content: dressCode,
      translations: translations('dressCode', (texts) =>
        sample.dress === 'empty' ? {} : texts.dressCode,
      ),
    },
    wishes: {
      content: { items: wishes.map((id) => ({ id })) },
      translations: translations('wishes', (texts) => {
        const byId = texts.wishes!.items as Record<string, unknown>;
        return {
          items: Object.fromEntries(
            wishes.map((id, index) => [id, byId[id] ?? byId[cycle(FIXTURE_IDS.wishes, index)]]),
          ),
        };
      }),
    },
    meta: { content: {}, translations: {} },
  };
}
