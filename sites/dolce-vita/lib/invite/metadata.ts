import type { Metadata } from 'next';

// Страница приглашения личная: поисковикам и предпросмотру ссылок она не нужна
export const inviteMetadata: Metadata = {
  title: 'Приглашение на свадьбу',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};
