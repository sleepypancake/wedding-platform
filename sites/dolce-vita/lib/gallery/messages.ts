import type { GalleryFailure } from '@wedding/site-kit';

// Языки страницы галереи (ADR-05 приглашений). Языки гостя и свадьбы пересекаются с этим
// списком: страница показывает только то, что умеет.
export const SITE_LOCALES = ['ru', 'en'] as const;
export type SiteLocale = (typeof SITE_LOCALES)[number];

export const isSiteLocale = (value: string): value is SiteLocale =>
  (SITE_LOCALES as readonly string[]).includes(value);

export const LOCALE_NAMES: Record<SiteLocale, string> = { ru: 'Русский', en: 'English' };

// Тексты страницы галереи на языках демо-сайта (ADR-05 приглашений)
export interface GalleryMessages {
  pageTitle: string;
  languageLabel: string;
  loading: string;
  retry: string;
  noscript: string;
  problems: {
    'network-error': { title: string; text: string };
    'server-error': { title: string; text: string };
    'rate-limited': { title: string; text: string };
    'not-found': { title: string; text: string };
  };
  empty: string;
  albumsLabel: string;
  albumOption: (name: string, count: number) => string;
  locked: string;
  albumEmpty: string;
  photosLabel: string;
  openPhoto: (index: number, total: number) => string;
  passwordTitle: string;
  passwordHint: string;
  passwordLabel: string;
  passwordSubmit: string;
  passwordChecking: string;
  passwordWrong: string;
  passwordFailed: string;
  lightboxLabel: string;
  photoOf: (index: number, total: number) => string;
  previous: string;
  next: string;
  close: string;
  uploadTitle: string;
  uploadHint: string;
  uploadRemaining: (count: number) => string;
  uploadLimitReached: string;
  chooseFiles: string;
  uploadFormats: string;
  uploading: (percent: number) => string;
  uploaded: string;
  remove: string;
  uploadErrors: Record<GalleryFailure, string>;
  myPhotosTitle: string;
  myPhotoAlt: (index: number) => string;
  statuses: { PENDING: string; APPROVED: string; REJECTED: string };
  deletePhoto: (index: number) => string;
  deleteFailed: string;
  deleted: string;
}

const ru: GalleryMessages = {
  pageTitle: 'Фото со свадьбы',
  languageLabel: 'Язык',
  loading: 'Загружаем фотографии…',
  retry: 'Повторить',
  noscript: 'Чтобы посмотреть фотографии, включите JavaScript в браузере.',
  problems: {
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
    'not-found': { title: 'Альбом не найден', text: 'Возможно, он скрыт или больше не доступен.' },
  },
  empty: 'Пока здесь нет альбомов.',
  albumsLabel: 'Альбомы',
  albumOption: (name, count) => `${name} (${count})`,
  locked: 'с паролем',
  albumEmpty: 'В этом альбоме пока нет фотографий.',
  photosLabel: 'Фотографии альбома',
  openPhoto: (index, total) => `Открыть фото ${index} из ${total}`,
  passwordTitle: 'Альбом закрыт паролем',
  passwordHint: 'Пароль вам сообщила пара.',
  passwordLabel: 'Пароль',
  passwordSubmit: 'Открыть альбом',
  passwordChecking: 'Проверяем…',
  passwordWrong: 'Пароль не подошёл. Проверьте и попробуйте ещё раз.',
  passwordFailed: 'Не удалось проверить пароль. Попробуйте ещё раз.',
  lightboxLabel: 'Просмотр фотографии',
  photoOf: (index, total) => `Фото ${index} из ${total}`,
  previous: 'Предыдущее фото',
  next: 'Следующее фото',
  close: 'Закрыть',
  uploadTitle: 'Добавьте свои фото',
  uploadHint: 'Фото появятся в альбоме после того, как их посмотрит пара.',
  uploadRemaining: (count) => `Можно загрузить ещё: ${count}`,
  uploadLimitReached: 'Вы загрузили максимум фотографий.',
  chooseFiles: 'Выбрать фото',
  uploadFormats: 'JPEG, PNG или WebP, до 20 МБ каждое.',
  uploading: (percent) => `Загружается: ${percent}%`,
  uploaded: 'Загружено, ждёт проверки',
  remove: 'Убрать из списка',
  uploadErrors: {
    'not-found': 'Ссылка перестала действовать. Попросите пару прислать новую.',
    conflict: 'Загрузка закрыта или вы достигли предела.',
    'too-large': 'Файл слишком большой: не больше 20 МБ.',
    unsupported: 'Подходят только фото JPEG, PNG или WebP.',
    rejected: 'Файл не принят.',
    'rate-limited': 'Слишком много попыток. Подождите минуту.',
    'network-error': 'Нет связи с сервером. Попробуйте ещё раз.',
    'server-error': 'Ошибка на нашей стороне. Попробуйте чуть позже.',
  },
  myPhotosTitle: 'Ваши фото',
  myPhotoAlt: (index) => `Ваше фото ${index}`,
  statuses: { PENDING: 'На проверке', APPROVED: 'Показано в альбоме', REJECTED: 'Не принято' },
  deletePhoto: (index) => `Удалить ваше фото ${index}`,
  deleteFailed: 'Не удалось удалить фото. Попробуйте ещё раз.',
  deleted: 'Фото удалено.',
};

const en: GalleryMessages = {
  pageTitle: 'Wedding photos',
  languageLabel: 'Language',
  loading: 'Loading photos…',
  retry: 'Try again',
  noscript: 'Please enable JavaScript in your browser to see the photos.',
  problems: {
    'network-error': {
      title: 'Cannot reach the server',
      text: 'Check your internet connection and try again.',
    },
    'server-error': {
      title: 'Something went wrong',
      text: 'It is a problem on our side. Please try again a little later.',
    },
    'rate-limited': { title: 'Too many attempts', text: 'Please wait a minute and try again.' },
    'not-found': {
      title: 'Album not found',
      text: 'It may be hidden or no longer available.',
    },
  },
  empty: 'There are no albums here yet.',
  albumsLabel: 'Albums',
  albumOption: (name, count) => `${name} (${count})`,
  locked: 'password protected',
  albumEmpty: 'There are no photos in this album yet.',
  photosLabel: 'Album photos',
  openPhoto: (index, total) => `Open photo ${index} of ${total}`,
  passwordTitle: 'This album is protected by a password',
  passwordHint: 'The couple has told you the password.',
  passwordLabel: 'Password',
  passwordSubmit: 'Open album',
  passwordChecking: 'Checking…',
  passwordWrong: 'That password did not work. Please check it and try again.',
  passwordFailed: 'Could not check the password. Please try again.',
  lightboxLabel: 'Photo viewer',
  photoOf: (index, total) => `Photo ${index} of ${total}`,
  previous: 'Previous photo',
  next: 'Next photo',
  close: 'Close',
  uploadTitle: 'Add your photos',
  uploadHint: 'Your photos will appear in the album after the couple has looked at them.',
  uploadRemaining: (count) => `You can upload ${count} more`,
  uploadLimitReached: 'You have uploaded the maximum number of photos.',
  chooseFiles: 'Choose photos',
  uploadFormats: 'JPEG, PNG or WebP, up to 20 MB each.',
  uploading: (percent) => `Uploading: ${percent}%`,
  uploaded: 'Uploaded, waiting for review',
  remove: 'Remove from list',
  uploadErrors: {
    'not-found': 'The link no longer works. Please ask the couple for a new one.',
    conflict: 'Uploads are closed or you have reached the limit.',
    'too-large': 'The file is too large: 20 MB at most.',
    unsupported: 'Only JPEG, PNG or WebP photos are accepted.',
    rejected: 'The file was not accepted.',
    'rate-limited': 'Too many attempts. Please wait a minute.',
    'network-error': 'Cannot reach the server. Please try again.',
    'server-error': 'A problem on our side. Please try again later.',
  },
  myPhotosTitle: 'Your photos',
  myPhotoAlt: (index) => `Your photo ${index}`,
  statuses: {
    PENDING: 'Waiting for review',
    APPROVED: 'Shown in the album',
    REJECTED: 'Not accepted',
  },
  deletePhoto: (index) => `Delete your photo ${index}`,
  deleteFailed: 'Could not delete the photo. Please try again.',
  deleted: 'Photo deleted.',
};

const MESSAGES: Record<SiteLocale, GalleryMessages> = { ru, en };

export const galleryMessagesFor = (locale: string): GalleryMessages =>
  isSiteLocale(locale) ? MESSAGES[locale] : MESSAGES.ru;
