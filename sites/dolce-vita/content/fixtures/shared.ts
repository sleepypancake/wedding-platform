// Образец наполнения (ADR-06 плана site-content): тестовые тексты прототипа из макета Figma
// (пара «Анна и Михаил», Севан), переложенные в форму хранения наполнения. Работает только при
// CONTENT_SOURCE=fixtures. Новые ссылки — только example.test; ссылка прототипа на площадку —
// публичная карточка места.

// Устойчивые id блоков и фото образца
export const FIXTURE_IDS = {
  events: [
    '6f1c0a52-0001-4c00-8000-000000000001',
    '6f1c0a52-0002-4c00-8000-000000000002',
    '6f1c0a52-0003-4c00-8000-000000000003',
    '6f1c0a52-0004-4c00-8000-000000000004',
    '6f1c0a52-0005-4c00-8000-000000000005',
    '6f1c0a52-0006-4c00-8000-000000000006',
    '6f1c0a52-0007-4c00-8000-000000000007',
    '6f1c0a52-0008-4c00-8000-000000000008',
  ],
  points: ['6f1c0a52-0101-4c00-8000-000000000101', '6f1c0a52-0102-4c00-8000-000000000102'],
  wishes: ['6f1c0a52-0201-4c00-8000-000000000201', '6f1c0a52-0202-4c00-8000-000000000202'],
  media: {
    palette: '6f1c0a52-0301-4c00-8000-000000000301',
    dresses: '6f1c0a52-0302-4c00-8000-000000000302',
    suits: '6f1c0a52-0303-4c00-8000-000000000303',
    church: '6f1c0a52-0304-4c00-8000-000000000304',
    hydrangea: '6f1c0a52-0305-4c00-8000-000000000305',
    bouquet: '6f1c0a52-0306-4c00-8000-000000000306',
    bow: '6f1c0a52-0307-4c00-8000-000000000307',
    lemons: '6f1c0a52-0308-4c00-8000-000000000308',
    flutes: '6f1c0a52-0309-4c00-8000-000000000309',
  },
} as const;

// Фото образца — рисунки самого сайта (вместо загруженных фото)
export const FIXTURE_MEDIA: Record<string, string> = Object.fromEntries(
  Object.entries(FIXTURE_IDS.media).map(([name, id]) => [id, `/art/${name}.webp`]),
);

// Дата и часовой пояс свадьбы образца: 2 июня 2027, 16:00 по Еревану
export const FIXTURE_EVENT = {
  eventDate: '2027-06-02T12:00:00.000Z',
  timezone: 'Asia/Yerevan',
} as const;

const [e1, e2, e3, e4, e5, e6, e7, e8] = FIXTURE_IDS.events;
const [p1, p2] = FIXTURE_IDS.points;
const [w1, w2] = FIXTURE_IDS.wishes;

// Части без языка: порядок блоков, время, картинки, ссылки, фото
export const FIXTURE_SHARED = {
  welcome: {},
  schedule: {
    events: [
      { id: e1, time: '15:30', illustration: 'coupe' },
      { id: e2, time: '16:00', illustration: 'rings' },
      { id: e3, time: '16:30', illustration: 'flutes' },
      { id: e4, time: '17:30', illustration: 'lemons' },
      { id: e5, time: '19:30', illustration: 'hydrangea' },
      { id: e6, time: '20:00', illustration: 'bow' },
      { id: e7, time: '21:30', illustration: 'cake' },
      { id: e8, time: '23:00', illustration: 'bouquet' },
    ],
  },
  location: {
    points: [
      {
        id: p1,
        mapUrl: 'https://yandex.com/maps/org/garden_inn_rezort_sevan/177681428203/',
        routeUrl: 'https://example.test/route',
      },
      { id: p2, routeUrl: 'https://example.test/transfer' },
    ],
  },
  dressCode: {
    palette: FIXTURE_IDS.media.palette,
    forHer: [FIXTURE_IDS.media.dresses],
    forHim: [FIXTURE_IDS.media.suits],
  },
  wishes: { items: [{ id: w1 }, { id: w2 }] },
  meta: {},
} as const;

export const ids = { e1, e2, e3, e4, e5, e6, e7, e8, p1, p2, w1, w2 };
