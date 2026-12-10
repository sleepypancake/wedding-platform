import { InviteApp } from '@/components/invite/invite-app';
import { requireFeature } from '@/lib/features';

export default function InvitePage() {
  requireFeature('rsvp');
  return <InviteApp routeLocale={null} />;
}
