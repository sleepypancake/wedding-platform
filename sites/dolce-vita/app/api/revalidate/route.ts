import { revalidateTag } from 'next/cache';
import { CONTENT_TAG } from '@/lib/content-source';
import { handleRevalidate } from '@/lib/revalidate';

// Сброс кэша наполнения после публикации. `expire: 0` — следующее открытие страницы берёт
// свежий ответ API, а не прошлую версию (ADR сессии 2026-12-10).
export const POST = (request: Request) =>
  handleRevalidate(request, () => revalidateTag(CONTENT_TAG, { expire: 0 }));
