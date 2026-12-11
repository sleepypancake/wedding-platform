import type { GuestInvitation } from '@wedding/contracts';
import type { SiteLocale } from '@/site.config';

// Образец блока RSVP для портфолио (план rsvp-site, вопрос 2): вымышленная семья из трёх
// человек с ребёнком и два вопроса анкеты из макета. «+1» бывает только у гостя, который в семье
// один (docs/features/guests.md), поэтому его показывает отдельный образец — одиночный гость.
// Работает только при CONTENT_SOURCE=fixtures: блок не ходит в API, «сохранённый» ответ живёт
// до перезагрузки.

// Что показать в образце. Обычный — форма; остальные — для проверки вёрстки состояний
// (/<язык>/samples/<вариант>?rsvp=<состояние>).
export const RSVP_SAMPLE_STATES = [
  'form',
  'solo',
  'no-link',
  'loading',
  'saved',
  'closed',
  'invalid-link',
  'network-error',
  'server-error',
  'rate-limited',
] as const;
export type RsvpSampleState = (typeof RSVP_SAMPLE_STATES)[number];

export const isRsvpSampleState = (value: unknown): value is RsvpSampleState =>
  typeof value === 'string' && (RSVP_SAMPLE_STATES as readonly string[]).includes(value);

export interface RsvpSample {
  state: RsvpSampleState;
  invitation: GuestInvitation;
}

export const RSVP_SAMPLE_IDS = {
  adult: '6f1c0a52-0401-4c00-8000-000000000401',
  partner: '6f1c0a52-0402-4c00-8000-000000000402',
  child: '6f1c0a52-0403-4c00-8000-000000000403',
  solo: '6f1c0a52-0404-4c00-8000-000000000404',
  diet: '6f1c0a52-0411-4c00-8000-000000000411',
  allergies: '6f1c0a52-0412-4c00-8000-000000000412',
} as const;

const FAMILY: Record<
  SiteLocale,
  {
    household: string;
    adult: [string, string];
    partner: [string, string];
    child: string;
    solo: [string, string];
  }
> = {
  ru: {
    household: 'Семья Беловых',
    adult: ['Ольга', 'Белова'],
    partner: ['Артём', 'Белов'],
    child: 'Соня',
    solo: ['Михаил', 'Орлов'],
  },
  en: {
    household: 'The Bellamy family',
    adult: ['Olivia', 'Bellamy'],
    partner: ['Arthur', 'Bellamy'],
    child: 'Sophie',
    solo: ['Michael', 'Orwell'],
  },
  hy: {
    household: 'Բելյանների ընտանիք',
    adult: ['Աննա', 'Բելյան'],
    partner: ['Արամ', 'Բելյան'],
    child: 'Սոնա',
    solo: ['Միքայել', 'Օրբելյան'],
  },
};

// Вопросы анкеты — как их задала бы пара: на всех языках свадьбы
const QUESTIONS: GuestInvitation['questions'] = [
  {
    id: RSVP_SAMPLE_IDS.diet,
    type: 'SINGLE_CHOICE',
    scope: 'GUEST',
    label: { ru: 'Предпочтения по питанию', en: 'Dietary preferences', hy: 'Սննդի նախընտրություն' },
    isRequired: true,
    options: [
      { value: 'standard', label: { ru: 'Обычное', en: 'Regular', hy: 'Սովորական' } },
      {
        value: 'vegetarian',
        label: { ru: 'Вегетарианское', en: 'Vegetarian', hy: 'Բուսակերական' },
      },
      { value: 'vegan', label: { ru: 'Веганское', en: 'Vegan', hy: 'Վեգան' } },
    ],
  },
  {
    id: RSVP_SAMPLE_IDS.allergies,
    type: 'TEXTAREA',
    scope: 'HOUSEHOLD',
    label: { ru: 'Есть ли аллергии?', en: 'Any allergies?', hy: 'Ալերգիա ունե՞ք' },
    isRequired: false,
    options: [],
  },
];

const ALLERGY_TEXT: Record<SiteLocale, string> = {
  ru: 'У Сони аллергия на орехи',
  en: 'Sophie is allergic to nuts',
  hy: 'Սոնան ալերգիա ունի ընկույզի նկատմամբ',
};

// Срок ответа образца: до него форма открыта, в «срок прошёл» — уже позади
const DEADLINE_AHEAD = '2027-05-01T15:00:00.000Z';
const DEADLINE_PASSED = '2026-01-10T20:00:00.000Z';
const SAVED_AT = '2026-12-01T09:30:00.000Z';

// Одиночный гость — семья из одного человека, названная по его имени; только ему пара может
// разрешить «+1»
function soloSample(locale: SiteLocale): RsvpSample {
  const [firstName, lastName] = FAMILY[locale].solo;
  return {
    state: 'solo',
    invitation: {
      weddingName: 'La dolce vita',
      householdName: `${firstName} ${lastName}`,
      guests: [
        { id: RSVP_SAMPLE_IDS.solo, firstName, lastName, isChild: false, plusOneAllowed: true },
      ],
      questions: QUESTIONS,
      languages: ['ru', 'en', 'hy'],
      rsvpDeadline: DEADLINE_AHEAD,
      closed: false,
      response: null,
    },
  };
}

export function rsvpSample(locale: SiteLocale, state: RsvpSampleState = 'form'): RsvpSample {
  if (state === 'solo') return soloSample(locale);
  const family = FAMILY[locale];
  const answered = state === 'saved' || state === 'closed';
  const invitation: GuestInvitation = {
    weddingName: 'La dolce vita',
    householdName: family.household,
    guests: [
      {
        id: RSVP_SAMPLE_IDS.adult,
        firstName: family.adult[0],
        lastName: family.adult[1],
        isChild: false,
        plusOneAllowed: false,
      },
      {
        id: RSVP_SAMPLE_IDS.partner,
        firstName: family.partner[0],
        lastName: family.partner[1],
        isChild: false,
        plusOneAllowed: false,
      },
      {
        id: RSVP_SAMPLE_IDS.child,
        firstName: family.child,
        lastName: null,
        isChild: true,
        plusOneAllowed: false,
      },
    ],
    questions: QUESTIONS,
    languages: ['ru', 'en', 'hy'],
    rsvpDeadline: state === 'closed' ? DEADLINE_PASSED : DEADLINE_AHEAD,
    closed: state === 'closed',
    response: answered
      ? {
          submittedAt: SAVED_AT,
          guests: [
            {
              guestId: RSVP_SAMPLE_IDS.adult,
              attendance: 'ACCEPTED',
              plusOne: false,
              plusOneName: null,
            },
            {
              guestId: RSVP_SAMPLE_IDS.partner,
              attendance: 'ACCEPTED',
              plusOne: false,
              plusOneName: null,
            },
            {
              guestId: RSVP_SAMPLE_IDS.child,
              attendance: 'DECLINED',
              plusOne: false,
              plusOneName: null,
            },
          ],
          answers: [
            { questionId: RSVP_SAMPLE_IDS.diet, guestId: RSVP_SAMPLE_IDS.adult, value: 'vegan' },
            {
              questionId: RSVP_SAMPLE_IDS.diet,
              guestId: RSVP_SAMPLE_IDS.partner,
              value: 'standard',
            },
            { questionId: RSVP_SAMPLE_IDS.allergies, guestId: null, value: ALLERGY_TEXT[locale] },
          ],
        }
      : null,
  };
  return { state, invitation };
}
