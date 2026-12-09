import { proxyGuestRequest } from '@/lib/guest-proxy';

export const GET = (request: Request) => proxyGuestRequest(request, '/guest/invitation');
