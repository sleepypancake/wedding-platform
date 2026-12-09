import type { ReactNode } from 'react';
import '@/app/globals.css';
import { fontVariables } from '@/app/fonts';

// Корневая разметка: у каждой группы маршрутов свой <html>, чтобы у страницы был свой lang
export function Document({ lang, children }: { lang: string; children: ReactNode }) {
  return (
    <html lang={lang} className={fontVariables}>
      <body>{children}</body>
    </html>
  );
}
