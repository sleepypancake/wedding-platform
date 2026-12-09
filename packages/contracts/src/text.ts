import { z } from 'zod';

// Однострочный и многострочный пользовательский текст без пробелов по краям.
// Нулевой символ PostgreSQL не принимает: без проверки запрос заканчивался бы 500.
export const textSchema = z
  .string()
  .trim()
  .refine((value) => !value.includes('\u0000'), 'Недопустимый символ');
