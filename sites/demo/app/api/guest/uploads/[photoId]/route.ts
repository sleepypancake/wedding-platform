import { isId, proxyGalleryRequest } from '@/lib/gallery-proxy';

export const DELETE = async (
  request: Request,
  { params }: { params: Promise<{ photoId: string }> },
) => {
  const { photoId } = await params;
  if (!isId(photoId)) return new Response(null, { status: 404 });
  return proxyGalleryRequest(request, {
    path: `/guest/uploads/${photoId}`,
    method: 'DELETE',
    token: 'required',
  });
};
