import { z } from 'zod';
import { emailSchema, newPasswordSchema } from './auth.js';
import { weddingRoleSchema } from './permissions.js';

export const addMemberRequestSchema = z.object({
  email: emailSchema,
  role: weddingRoleSchema,
});

export const updateMemberRequestSchema = z.object({
  role: weddingRoleSchema,
});

export const weddingMemberSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  role: weddingRoleSchema,
  // false — человек ещё не задал пароль по ссылке и войти не может
  hasPassword: z.boolean(),
});

// Токен виден только здесь: в базе лежит его хеш
export const accountLinkSchema = z.object({
  token: z.string(),
  expiresAt: z.string(),
});

export const addMemberResponseSchema = z.object({
  member: weddingMemberSchema,
  // null — у человека уже есть пароль или он администратор платформы
  link: accountLinkSchema.nullable(),
});

export const acceptLinkRequestSchema = z.object({
  token: z.string().min(1).max(100),
  password: newPasswordSchema,
});

export const acceptLinkResponseSchema = z.object({
  // с этим email затем входят
  email: z.string(),
});

export type AddMemberRequest = z.infer<typeof addMemberRequestSchema>;
export type UpdateMemberRequest = z.infer<typeof updateMemberRequestSchema>;
export type WeddingMember = z.infer<typeof weddingMemberSchema>;
export type AccountLink = z.infer<typeof accountLinkSchema>;
export type AddMemberResponse = z.infer<typeof addMemberResponseSchema>;
export type AcceptLinkRequest = z.infer<typeof acceptLinkRequestSchema>;
export type AcceptLinkResponse = z.infer<typeof acceptLinkResponseSchema>;
