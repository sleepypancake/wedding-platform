import { withFeature } from '@/lib/features';
import { proxyGalleryRequest } from '@/lib/gallery-proxy';
import { weddingIdFrom } from '@/lib/wedding-host';

// Какая свадьба показывается — WEDDING_ID или адрес сайта (proxy.ts), а не параметр гостя
export const GET = withFeature('gallery', (request: Request) => {
  const weddingId = weddingIdFrom(request.headers) ?? '';
  return proxyGalleryRequest(request, {
    path: `/public/weddings/${encodeURIComponent(weddingId)}/gallery`,
    method: 'GET',
    token: 'none',
  });
});
