import { z } from 'zod';
import { accessRoleSchema, permissionSchema } from './permissions.js';
import { weddingStatusSchema } from './wedding.js';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

// Email хранится и сравнивается только в нижнем регистре (в базе это проверяет CHECK).
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

// Задание пароля (ADR-02). При входе минимум не проверяется: хватает верхней границы.
export const newPasswordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);

export const loginRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});

export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const meWeddingSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  status: weddingStatusSchema,
  role: accessRoleSchema,
  permissions: z.array(permissionSchema),
});

export const meResponseSchema = z.object({
  email: z.string(),
  // действия вне конкретной свадьбы: сейчас это создание свадьбы
  isPlatformAdmin: z.boolean(),
  weddings: z.array(meWeddingSchema),
});

export type MeWedding = z.infer<typeof meWeddingSchema>;
export type MeResponse = z.infer<typeof meResponseSchema>;
