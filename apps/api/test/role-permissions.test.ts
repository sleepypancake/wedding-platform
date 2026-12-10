import {
  accessRoleSchema,
  PERMISSIONS,
  type AccessRole,
  type Permission,
} from '@wedding/contracts';
import { describe, expect, it } from 'vitest';
import { can, permissionsOf } from '../src/modules/access/role-permissions.js';

// Таблица ADR-03 прав и ADR-02 свадеб: PLANNER, COUPLE, PLATFORM_ADMIN
const ADR_03: Record<Permission, [boolean, boolean, boolean]> = {
  'wedding.view': [true, true, true],
  'settings.edit': [true, true, true],
  'content.edit': [true, true, true],
  'guests.view': [true, true, true],
  'guests.edit': [true, true, true],
  'invitations.manage': [true, true, true],
  'gallery.manage': [true, true, true],
  // организатор публикует с плана site-content (ADR-03)
  'site.publish': [true, true, true],
  'members.manage': [false, true, true],
  'members.invite': [false, false, true],
  'wedding.manage': [false, false, true],
};
const COLUMNS: AccessRole[] = ['PLANNER', 'COUPLE', 'PLATFORM_ADMIN'];

const cases = Object.entries(ADR_03).flatMap(([permission, allowed]) =>
  COLUMNS.map((role, column) => [role, permission as Permission, allowed[column]!] as const),
);

describe('Матрица ролей и прав', () => {
  it.each(cases)('%s и %s: %s', (role, permission, allowed) => {
    expect(can(role, permission)).toBe(allowed);
    expect(permissionsOf(role).includes(permission)).toBe(allowed);
  });

  it('таблица теста покрывает все роли и все права', () => {
    expect(Object.keys(ADR_03).sort()).toEqual([...PERMISSIONS].sort());
    expect([...COLUMNS].sort()).toEqual([...accessRoleSchema.options].sort());
  });
});
