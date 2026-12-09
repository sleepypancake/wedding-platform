import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Document } from '@/components/document';

export const metadata: Metadata = {
  title: 'Приглашение на свадьбу',
  description: 'Заготовка сайта-приглашения',
};

export default function SiteLayout({ children }: { children: ReactNode }) {
  return <Document lang="ru">{children}</Document>;
}
