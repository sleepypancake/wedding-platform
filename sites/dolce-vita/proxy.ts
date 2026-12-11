import { NextResponse, type NextRequest } from 'next/server';
import { routeSiteRequest, WEDDING_HEADER } from '@/lib/wedding-host';

// Прокси Next.js (ADR-02 плана site-domains): перед каждой страницей и маршрутом выбирает
// свадьбу по адресу запроса. Решение — в lib/wedding-host.ts, здесь — только ответ Next.
const NOT_FOUND_PAGE = '/site-not-found';
// маршруты сайта без страницы: неизвестному адресу — пустой 404
const isRouteWithoutPage = (pathname: string) =>
  pathname.startsWith('/api/') ||
  pathname.startsWith('/content-media/') ||
  pathname.startsWith('/media/');

const plain = (status: number) =>
  new NextResponse(null, {
    status,
    headers: { 'cache-control': 'no-store', ...(status === 503 ? { 'retry-after': '30' } : {}) },
  });

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const route = await routeSiteRequest(request.nextUrl, request.headers);

  if (route.kind === 'redirect') return NextResponse.redirect(route.location, 308);
  if (route.kind === 'unavailable') return plain(503);
  if (route.kind === 'not-found') {
    if (isRouteWithoutPage(request.nextUrl.pathname)) return plain(404);
    return NextResponse.rewrite(new URL(NOT_FOUND_PAGE, request.url));
  }

  // заголовок свадьбы ставит только этот прокси: пришедший от браузера отбрасывается
  const headers = new Headers(request.headers);
  headers.delete(WEDDING_HEADER);
  if (route.weddingId !== null) headers.set(WEDDING_HEADER, route.weddingId);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // статичные файлы одинаковы для всех свадеб и не зависят от адреса
  matcher: ['/((?!_next/static|_next/image|art/|favicon.ico).*)'],
};
