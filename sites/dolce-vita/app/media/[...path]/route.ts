import { withFeature } from '@/lib/features';
import { proxyMedia } from '@/lib/gallery-proxy';

export const GET = withFeature(
  'gallery',
  async (request: Request, { params }: { params: Promise<{ path: string[] }> }) =>
    proxyMedia(request, (await params).path),
);
