import { questionOptionSchema, type QuestionOption } from '@wedding/contracts';
import { z } from 'zod';

const configSchema = z.object({ options: z.array(questionOptionSchema) });

// Варианты ответа лежат в RSVPQuestion.config: { "options": [{ "value", "label": { ru, en } }] }
export function readOptions(config: unknown): QuestionOption[] {
  const parsed = configSchema.safeParse(config);
  return parsed.success ? parsed.data.options : [];
}

export const optionsConfig = (options: QuestionOption[]) => ({ options });
