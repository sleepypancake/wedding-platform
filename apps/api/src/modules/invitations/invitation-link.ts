export interface LinkSettings {
  siteUrl: string;
  // языки сайта свадьбы; первый — основной
  languages: readonly string[];
}

// Ссылка приглашения (ADR-01, ADR-05): <адрес сайта>[/<язык семьи>]/invite#<токен>.
// Язык, которого нет в списке языков свадьбы, считается невыбранным.
export function buildInvitationUrl(
  { siteUrl, languages }: LinkSettings,
  locale: string | null,
  token: string,
): string {
  const base = siteUrl.replace(/\/+$/, '');
  const prefix = locale && languages.includes(locale) ? `/${locale}` : '';

  return `${base}${prefix}/invite#${token}`;
}
