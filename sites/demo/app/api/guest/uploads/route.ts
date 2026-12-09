import { proxyGalleryRequest } from '@/lib/gallery-proxy';

export const GET = (request: Request) =>
  proxyGalleryRequest(request, { path: '/guest/uploads', method: 'GET', token: 'required' });

export const POST = (request: Request) =>
  proxyGalleryRequest(request, {
    path: '/guest/uploads',
    method: 'POST',
    token: 'required',
    body: 'file',
  });
