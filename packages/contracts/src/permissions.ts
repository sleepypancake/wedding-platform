import { z } from 'zod';

// Только имена прав: какая роль что может, решает API (ADR-03).
export const PERMISSIONS = [
  'wedding.view',
  'settings.edit',
  'content.edit',
  'guests.view',
  'guests.edit',
  'invitations.manage',
  'gallery.manage',
  'site.publish',
  'members.manage',
  // только у администратора платформы
  'members.invite',
  'wedding.manage',
] as const;

export const permissionSchema = z.enum(PERMISSIONS);

export type Permission = z.infer<typeof permissionSchema>;

// Роли участника свадьбы
export const weddingRoleSchema = z.enum(['COUPLE', 'PLANNER']);

export type WeddingRole = z.infer<typeof weddingRoleSchema>;

// Роль, с которой пользователь действует в свадьбе: участник или администратор платформы
export const accessRoleSchema = z.enum([...weddingRoleSchema.options, 'PLATFORM_ADMIN']);

export type AccessRole = z.infer<typeof accessRoleSchema>;
