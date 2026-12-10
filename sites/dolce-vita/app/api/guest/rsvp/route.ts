import { withFeature } from '@/lib/features';
import { proxyGuestRequest } from '@/lib/guest-proxy';

export const PUT = withFeature('rsvp', (request: Request) =>
  proxyGuestRequest(request, '/guest/rsvp'),
);
