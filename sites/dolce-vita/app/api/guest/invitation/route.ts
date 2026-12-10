import { withFeature } from '@/lib/features';
import { proxyGuestRequest } from '@/lib/guest-proxy';

export const GET = withFeature('rsvp', (request: Request) =>
  proxyGuestRequest(request, '/guest/invitation'),
);
