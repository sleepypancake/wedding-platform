import { headers } from 'next/headers';
import { SoonPage } from '@/components/site/soon-page';
import { localeFromHeader } from '@/lib/accept-language';

// «Сайт не найден»: без названий свадеб и личных данных, только герб и общая фраза
export default async function SiteNotFound() {
  const locale = localeFromHeader((await headers()).get('accept-language'));
  return <SoonPage locale={locale} variant="siteNotFound" />;
}
