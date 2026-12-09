import { proxyMedia } from '@/lib/gallery-proxy';

export const GET = async (request: Request, { params }: { params: Promise<{ path: string[] }> }) =>
  proxyMedia(request, (await params).path);
