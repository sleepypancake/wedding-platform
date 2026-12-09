// Тексты страницы приглашения на языках демо-сайта (ADR-05). Языки гостя и свадьбы пересекаются
// с этим списком: сайт показывает только то, что умеет.
export const SITE_LOCALES = ['ru', 'en'] as const;
export type SiteLocale = (typeof SITE_LOCALES)[number];

export const isSiteLocale = (value: string): value is SiteLocale =>
  (SITE_LOCALES as readonly string[]).includes(value);

export const LOCALE_NAMES: Record<SiteLocale, string> = { ru: 'Русский', en: 'English' };

export interface Messages {
  pageTitle: string;
  languageLabel: string;
  loading: string;
  retry: string;
  reload: string;
  problems: {
    'invalid-link': { title: string; text: string };
    'network-error': { title: string; text: string };
    'server-error': { title: string; text: string };
    'rate-limited': { title: string; text: string };
  };
  noscript: string;
  greeting: (household: string) => string;
  invitedTo: (wedding: string) => string;
  deadline: (date: string) => string;
  closed: string;
  guestsHeading: string;
  child: string;
  attending: string;
  notAttending: string;
  plusOne: string;
  plusOneName: string;
  questionsHeading: string;
  optional: string;
  forGuest: (name: string) => string;
  yes: string;
  no: string;
  submit: string;
  submitting: string;
  edit: string;
  cancelEdit: string;
  errorSummary: string;
  errors: {
    'attendance-missing': string;
    'answer-required': string;
    'answer-invalid': string;
    'plus-one-name-too-long': (max: number) => string;
  };
  submitErrors: {
    conflict: string;
    rejected: string;
    'invalid-link': string;
    'network-error': string;
    'server-error': string;
    'rate-limited': string;
  };
  savedTitle: string;
  savedText: (date: string) => string;
  savedPlusOne: (name: string | null) => string;
}

const ru: Messages = {
  pageTitle: 'Приглашение на свадьбу',
  languageLabel: 'Язык',
  loading: 'Загружаем приглашение…',
  retry: 'Повторить',
  reload: 'Обновить страницу',
  problems: {
    'invalid-link': {
      title: 'Ссылка не работает',
      text: 'Ссылка недействительна или устарела. Попросите пару прислать новую.',
    },
    'network-error': {
      title: 'Нет связи с сервером',
      text: 'Проверьте интернет и попробуйте ещё раз.',
    },
    'server-error': {
      title: 'Что-то пошло не так',
      text: 'Ошибка на нашей стороне. Попробуйте чуть позже.',
    },
    'rate-limited': {
      title: 'Слишком много попыток',
      text: 'Подождите минуту и попробуйте снова.',
    },
  },
  noscript: 'Чтобы ответить на приглашение, включите JavaScript в браузере.',
  greeting: (household) => `Здравствуйте, ${household}!`,
  invitedTo: (wedding) => `Приглашаем вас на свадьбу: ${wedding}`,
  deadline: (date) => `Пожалуйста, ответьте до ${date}.`,
  closed:
    'Срок ответа прошёл, ответ можно только посмотреть. Если что-то нужно изменить, свяжитесь с парой.',
  guestsHeading: 'Кто придёт',
  child: 'ребёнок',
  attending: 'Придёт',
  notAttending: 'Не сможет прийти',
  plusOne: 'Придёт с парой (+1)',
  plusOneName: 'Имя спутника (необязательно)',
  questionsHeading: 'Несколько вопросов',
  optional: '(необязательно)',
  forGuest: (name) => `Гость: ${name}`,
  yes: 'Да',
  no: 'Нет',
  submit: 'Отправить ответ',
  submitting: 'Отправляем…',
  edit: 'Изменить ответ',
  cancelEdit: 'Отмена',
  errorSummary: 'Проверьте ответ: часть полей не заполнена или заполнена неверно.',
  errors: {
    'attendance-missing': 'Выберите, придёт ли гость.',
    'answer-required': 'Ответьте на этот вопрос.',
    'answer-invalid': 'Проверьте ответ.',
    'plus-one-name-too-long': (max) => `Не больше ${max} символов.`,
  },
  submitErrors: {
    conflict:
      'Состав приглашения изменился или срок ответа истёк. Обновите страницу и проверьте ответ.',
    rejected: 'Ответ не принят. Проверьте поля и попробуйте ещё раз.',
    'invalid-link': 'Ссылка перестала действовать. Попросите пару прислать новую.',
    'network-error': 'Нет связи с сервером. Ответ не отправлен — попробуйте ещё раз.',
    'server-error': 'Ошибка на нашей стороне. Ответ не отправлен — попробуйте чуть позже.',
    'rate-limited': 'Слишком много попыток. Подождите минуту и отправьте снова.',
  },
  savedTitle: 'Ответ сохранён',
  savedText: (date) => `Спасибо! Мы получили ваш ответ (${date}).`,
  savedPlusOne: (name) => (name ? `с парой: ${name}` : 'с парой'),
};

const en: Messages = {
  pageTitle: 'Wedding invitation',
  languageLabel: 'Language',
  loading: 'Loading your invitation…',
  retry: 'Try again',
  reload: 'Reload the page',
  problems: {
    'invalid-link': {
      title: 'This link does not work',
      text: 'The link is invalid or has expired. Please ask the couple for a new one.',
    },
    'network-error': {
      title: 'Cannot reach the server',
      text: 'Check your internet connection and try again.',
    },
    'server-error': {
      title: 'Something went wrong',
      text: 'It is a problem on our side. Please try again a little later.',
    },
    'rate-limited': {
      title: 'Too many attempts',
      text: 'Please wait a minute and try again.',
    },
  },
  noscript: 'Please enable JavaScript in your browser to reply to the invitation.',
  greeting: (household) => `Hello, ${household}!`,
  invitedTo: (wedding) => `You are invited to the wedding: ${wedding}`,
  deadline: (date) => `Please reply by ${date}.`,
  closed:
    'The reply deadline has passed, so your reply can only be viewed. If something needs to change, please contact the couple.',
  guestsHeading: 'Who is coming',
  child: 'child',
  attending: 'Will attend',
  notAttending: 'Cannot attend',
  plusOne: 'Bringing a partner (+1)',
  plusOneName: "Partner's name (optional)",
  questionsHeading: 'A few questions',
  optional: '(optional)',
  forGuest: (name) => `Guest: ${name}`,
  yes: 'Yes',
  no: 'No',
  submit: 'Send reply',
  submitting: 'Sending…',
  edit: 'Change reply',
  cancelEdit: 'Cancel',
  errorSummary: 'Please check your reply: some fields are empty or filled in incorrectly.',
  errors: {
    'attendance-missing': 'Choose whether this guest will attend.',
    'answer-required': 'Please answer this question.',
    'answer-invalid': 'Please check this answer.',
    'plus-one-name-too-long': (max) => `At most ${max} characters.`,
  },
  submitErrors: {
    conflict:
      'The invitation changed or the reply deadline has passed. Reload the page and check your reply.',
    rejected: 'Your reply was not accepted. Please check the fields and try again.',
    'invalid-link': 'The link no longer works. Please ask the couple for a new one.',
    'network-error': 'Cannot reach the server. Your reply was not sent — please try again.',
    'server-error': 'A problem on our side. Your reply was not sent — please try again later.',
    'rate-limited': 'Too many attempts. Please wait a minute and send again.',
  },
  savedTitle: 'Reply saved',
  savedText: (date) => `Thank you! We have received your reply (${date}).`,
  savedPlusOne: (name) => (name ? `with a partner: ${name}` : 'with a partner'),
};

export const MESSAGES: Record<SiteLocale, Messages> = { ru, en };

export const messagesFor = (locale: string): Messages =>
  isSiteLocale(locale) ? MESSAGES[locale] : MESSAGES.ru;
