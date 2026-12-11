// Тестовые учётные записи: создаются заново перед каждым прогоном только в wedding_test
export const PASSWORD = 'e2e-test-password';
export const COUPLE_EMAIL = 'e2e-couple@example.test';
// своя учётная запись сценария оформления: его входы не расходуют лимит попыток пары
export const LAYOUT_EMAIL = 'e2e-layout@example.test';
export const WEDDING = { name: 'E2E свадьба', slug: 'e2e-wedding' };
export const ADMIN_EMAIL = 'e2e-admin@example.test';
// этих двоих и эту свадьбу создаёт сам сценарий через админку
export const MEMBER_EMAIL = 'e2e-member@example.test';
export const PLANNER_EMAIL = 'e2e-planner@example.test';
export const NEW_WEDDING = { name: 'E2E Анна и Пётр', slug: 'e2e-anna-petr' };
// свадьба для сценария приглашений: создаётся заранее, адрес сайта и языки ей задаёт сам сценарий
export const INVITE_WEDDING = { name: 'E2E приглашения', slug: 'e2e-invitations' };
// свадьба для сценария галереи: идентификатор задан заранее, потому что демо-сайт получает его в настройке
// WEDDING_ID при запуске (ADR-03), а аккаунты создаются позже, уже после запуска сайта
export const GALLERY_WEDDING = {
  id: '5a1e0000-0000-4000-8000-000000000001',
  name: 'E2E галерея',
  slug: 'e2e-gallery',
};
// две свадьбы для сценария импорта и выгрузки гостей: из первой выгружают, во вторую загружают
export const IMPORT_WEDDING = { name: 'E2E импорт гостей', slug: 'e2e-guests-import' };
export const IMPORT_TARGET_WEDDING = { name: 'E2E импорт во вторую', slug: 'e2e-guests-import-2' };
// свадьба для сценария наполнения сайта: идентификатор задан заранее — сайт dolce-vita на живом
// API получает его в WEDDING_ID при запуске (как и галерея)
export const SITE_WEDDING = {
  id: '5a1e0000-0000-4000-8000-000000000002',
  name: 'E2E сайт',
  slug: 'e2e-site',
};
// сценарий адресов сайта (план site-domains): две свадьбы на одном сервере dolce-vita без
// WEDDING_ID. Свои администратор и пара — их входы не расходуют лимиты других сценариев
export const DOMAINS_ADMIN_EMAIL = 'e2e-domains-admin@example.test';
export const DOMAINS_COUPLE_EMAIL = 'e2e-domains-couple@example.test';
export const DOMAIN_WEDDINGS = [
  {
    id: '5a1e0000-0000-4000-8000-000000000003',
    name: 'E2E адреса: Анна и Марк',
    slug: 'e2e-domains-a',
  },
  {
    id: '5a1e0000-0000-4000-8000-000000000004',
    name: 'E2E адреса: Вера и Лев',
    slug: 'e2e-domains-b',
  },
] as const;
