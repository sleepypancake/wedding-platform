import { z } from 'zod';

export const weddingNameSchema = z.string().trim().min(1).max(200);

// Годится для адреса: латиница в нижнем регистре, цифры и одиночные дефисы
export const weddingSlugSchema = z
  .string()
  .max(63)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
