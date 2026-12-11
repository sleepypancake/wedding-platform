import { notFound } from 'next/navigation';

// Сюда proxy.ts переписывает запрос с неизвестного адреса: ответ — 404 со страницей
// «Сайт не найден» (not-found.tsx рядом)
export default function SiteNotFoundRoute() {
  notFound();
}
