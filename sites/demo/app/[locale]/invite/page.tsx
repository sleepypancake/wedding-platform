import { InviteApp } from '@/components/invite/invite-app';

export default async function LocaleInvitePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return <InviteApp routeLocale={locale} />;
}
