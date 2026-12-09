import { isId, proxyGalleryRequest } from '@/lib/gallery-proxy';

export const POST = async (
  request: Request,
  { params }: { params: Promise<{ albumId: string }> },
) => {
  const { albumId } = await params;
  if (!isId(albumId)) return new Response(null, { status: 404 });
  return proxyGalleryRequest(request, {
    path: `/public/albums/${albumId}/unlock`,
    method: 'POST',
    token: 'none',
    body: 'json',
  });
};
