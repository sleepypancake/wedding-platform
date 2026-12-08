import { PERMISSIONS, type AccessRole, type Permission } from '@wedding/contracts';

// Единственное место, где роли сопоставлены правам: таблица ADR-03, docs/03-Доступы.md.
const PLANNER: readonly Permission[] = [
  'wedding.view',
  'settings.edit',
  'content.edit',
  'guests.view',
  'guests.edit',
  'invitations.manage',
  'gallery.manage',
];

const ROLE_PERMISSIONS: Record<AccessRole, readonly Permission[]> = {
  PLANNER,
  COUPLE: [...PLANNER, 'site.publish', 'members.manage'],
  PLATFORM_ADMIN: PERMISSIONS,
};

export function permissionsOf(role: AccessRole): Permission[] {
  return [...ROLE_PERMISSIONS[role]];
}

export function can(role: AccessRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
