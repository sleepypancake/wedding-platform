// Тестовые учётные записи: создаются заново перед каждым прогоном только в wedding_test
export const PASSWORD = 'e2e-test-password';
export const COUPLE_EMAIL = 'e2e-couple@example.test';
export const WEDDING = { name: 'E2E свадьба', slug: 'e2e-wedding' };
export const ADMIN_EMAIL = 'e2e-admin@example.test';
// этих двоих и эту свадьбу создаёт сам сценарий через админку
export const MEMBER_EMAIL = 'e2e-member@example.test';
export const PLANNER_EMAIL = 'e2e-planner@example.test';
export const NEW_WEDDING = { name: 'E2E Анна и Пётр', slug: 'e2e-anna-petr' };
// свадьба для сценария приглашений: создаётся заранее, адрес сайта и языки ей задаёт сам сценарий
export const INVITE_WEDDING = { name: 'E2E приглашения', slug: 'e2e-invitations' };
