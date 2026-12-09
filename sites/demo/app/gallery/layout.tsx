import type { ReactNode } from 'react';
import { Document } from '@/components/document';
import { inviteMetadata } from '@/lib/invite/metadata';

// Галерея для гостей: поисковикам и предпросмотру ссылок она не нужна
export const metadata = { ...inviteMetadata, title: 'Фото со свадьбы' };

export default function GalleryLayout({ children }: { children: ReactNode }) {
  return <Document lang="ru">{children}</Document>;
}
