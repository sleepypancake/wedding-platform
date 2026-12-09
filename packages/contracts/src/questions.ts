import { z } from 'zod';
import { localizedTextSchema } from './locale.js';
import { textSchema } from './text.js';

export const QUESTIONS_PER_WEDDING_LIMIT = 50;
export const QUESTION_LABEL_MAX_LENGTH = 300;
export const OPTION_LABEL_MAX_LENGTH = 200;
export const OPTIONS_PER_QUESTION_LIMIT = 20;
export const TEXT_ANSWER_MAX_LENGTH = 500;
export const TEXTAREA_ANSWER_MAX_LENGTH = 2000;
export const NUMBER_ANSWER_LIMIT = 1_000_000_000;

export const questionTypeSchema = z.enum([
  'TEXT',
  'TEXTAREA',
  'NUMBER',
  'BOOLEAN',
  'SINGLE_CHOICE',
  'MULTIPLE_CHOICE',
]);

// «семья» — один ответ на приглашение, «гость» — ответ за каждого, кто придёт (ADR-04)
export const questionScopeSchema = z.enum(['HOUSEHOLD', 'GUEST']);

export const CHOICE_TYPES = ['SINGLE_CHOICE', 'MULTIPLE_CHOICE'] as const;

export const isChoiceType = (type: QuestionType): boolean =>
  (CHOICE_TYPES as readonly string[]).includes(type);

export const questionLabelSchema = localizedTextSchema(QUESTION_LABEL_MAX_LENGTH);

// value у нового варианта назначает API; у существующего его указывают, чтобы ответы не потерялись
export const questionOptionInputSchema = z.object({
  value: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,40}$/)
    .optional(),
  label: localizedTextSchema(OPTION_LABEL_MAX_LENGTH),
});

export const questionOptionSchema = z.object({
  value: z.string(),
  label: z.record(z.string(), z.string()),
});

const optionsInput = z.array(questionOptionInputSchema).max(OPTIONS_PER_QUESTION_LIMIT);

export const createQuestionRequestSchema = z.object({
  type: questionTypeSchema,
  scope: questionScopeSchema,
  label: questionLabelSchema,
  isRequired: z.boolean().optional(),
  options: optionsInput.optional(),
});

// Тип и область у созданного вопроса не меняются: ответы потеряли бы смысл
export const updateQuestionRequestSchema = z.object({
  label: questionLabelSchema.optional(),
  isRequired: z.boolean().optional(),
  isActive: z.boolean().optional(),
  options: optionsInput.optional(),
});

export const reorderQuestionsRequestSchema = z.object({
  questionIds: z.array(z.guid()).max(QUESTIONS_PER_WEDDING_LIMIT),
});

export const questionSchema = z.object({
  id: z.uuid(),
  type: questionTypeSchema,
  scope: questionScopeSchema,
  label: z.record(z.string(), z.string()),
  isRequired: z.boolean(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
  // пусто у вопросов без вариантов
  options: z.array(questionOptionSchema),
  // есть ли ответы: такой вопрос нельзя удалить, только выключить
  hasAnswers: z.boolean(),
});

// Значение ответа: текст, число, да/нет, значение варианта или список значений
export const answerValueSchema = z.union([
  textSchema.max(TEXTAREA_ANSWER_MAX_LENGTH),
  z.number().finite(),
  z.boolean(),
  z.array(z.string().max(40)).max(OPTIONS_PER_QUESTION_LIMIT),
]);

export type QuestionType = z.infer<typeof questionTypeSchema>;
export type QuestionScope = z.infer<typeof questionScopeSchema>;
export type QuestionOption = z.infer<typeof questionOptionSchema>;
export type QuestionOptionInput = z.infer<typeof questionOptionInputSchema>;
export type CreateQuestionRequest = z.infer<typeof createQuestionRequestSchema>;
export type UpdateQuestionRequest = z.infer<typeof updateQuestionRequestSchema>;
export type ReorderQuestionsRequest = z.infer<typeof reorderQuestionsRequestSchema>;
export type Question = z.infer<typeof questionSchema>;
export type AnswerValue = z.infer<typeof answerValueSchema>;
