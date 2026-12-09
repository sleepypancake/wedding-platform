import { proxyGuestRequest } from '@/lib/guest-proxy';

export const PUT = (request: Request) => proxyGuestRequest(request, '/guest/rsvp');
