import { InviteApp } from '@/components/invite/invite-app';
import { requireFeature } from '@/lib/features';

export default async function LocaleInvitePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  requireFeature('rsvp');
  const { locale } = await params;
  return <InviteApp routeLocale={locale} />;
}
