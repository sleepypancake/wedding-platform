import { proxyGalleryRequest } from '@/lib/gallery-proxy';

export const GET = (request: Request) =>
  proxyGalleryRequest(request, { path: '/guest/gallery', method: 'GET', token: 'required' });
