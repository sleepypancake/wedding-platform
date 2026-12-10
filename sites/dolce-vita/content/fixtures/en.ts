import { ids } from './shared';

// Тексты прототипа из макета Figma — образец, не данные настоящей свадьбы (ADR-06)
export const en = {
  welcome: {
    nameFirst: 'Anna',
    nameSecond: 'Mikhail',
    taglineFirst: 'One summer. One love.',
    taglineSecond: 'And you by our side.',
  },
  schedule: {
    intro: 'From the first toast to the last dance. We enjoy every minute.',
    events: {
      [ids.e1]: {
        title: 'Welcome aperitivo',
        text: 'We greet our guests: light bites, lemonade, prosecco, live music',
      },
      [ids.e2]: {
        title: 'Wedding ceremony',
        text: 'The official ceremony in the church on the lake shore',
      },
      [ids.e3]: {
        title: 'Champagne & congratulations',
        text: 'Congratulations and photos with the newlyweds',
      },
      [ids.e4]: {
        title: 'Italian garden dinner',
        text: 'The festive dinner begins on the terrace',
      },
      [ids.e5]: { title: 'First dance', text: 'Our first dance, and then the party begins' },
      [ids.e6]: { title: 'Dolce vita party', text: 'Dancing, music, cocktails' },
      [ids.e7]: { title: 'Wedding cake', text: 'The sweet moment of our evening' },
      [ids.e8]: {
        title: 'Finale',
        text: 'We hug and watch a festive firework to end the evening',
      },
    },
  },
  location: {
    intro: 'A church on the shore of Lake Sevan, a summer evening and the longest dinner',
    points: {
      [ids.p1]: {
        name: 'Garden Inn Resort Sevan',
        description:
          'We meet at the hotel, then head to the church for the ceremony and return to celebrate together',
      },
      [ids.p2]: {
        name: 'Transfer from Yerevan',
        description: 'If you leave from Yerevan, the transfer departs at 14:30',
        address: 'Yerevan, we will send the meeting point the day before',
      },
    },
  },
  dressCode: {
    mood: 'Colours of the Italian summer',
    text: 'For one evening we will try to recreate an Italian evening by Lake Como. It may get cool later — bring a warm layer',
  },
  wishes: {
    items: {
      [ids.w1]: { title: 'Flowers and words', text: 'We would love flowers and warm words.' },
      [ids.w2]: {
        title: 'Instead of gifts',
        text: 'Simply bring a good mood and photos to remember the day.',
      },
    },
  },
  meta: {},
};
