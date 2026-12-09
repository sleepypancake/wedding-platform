import { z } from 'zod';
import { GUEST_NAME_MAX_LENGTH } from './guests.js';
import { GUESTS_PER_INVITATION_LIMIT, invitationStatusSchema } from './invitations.js';
import {
  answerValueSchema,
  QUESTIONS_PER_WEDDING_LIMIT,
  questionOptionSchema,
  questionScopeSchema,
  questionTypeSchema,
} from './questions.js';
import { textSchema } from './text.js';

export const attendanceSchema = z.enum(['ACCEPTED', 'DECLINED']);

// ---- гость: приглашение по ссылке (ADR-01) ----

// Только то, что нужно гостю: без заметок, контактов и данных других семей
export const guestInviteeSchema = z.object({
  id: z.uuid(),
  firstName: z.string(),
  lastName: z.string().nullable(),
  isChild: z.boolean(),
  plusOneAllowed: z.boolean(),
});

export const guestQuestionSchema = z.object({
  id: z.uuid(),
  type: questionTypeSchema,
  scope: questionScopeSchema,
  label: z.record(z.string(), z.string()),
  isRequired: z.boolean(),
  options: z.array(questionOptionSchema),
});

export const guestAnswerSchema = z.object({
  questionId: z.uuid(),
  // null — ответ на семью целиком
  guestId: z.uuid().nullable(),
  value: answerValueSchema,
});

export const guestAttendanceSchema = z.object({
  guestId: z.uuid(),
  attendance: attendanceSchema,
  plusOne: z.boolean(),
  plusOneName: z.string().nullable(),
});

export const guestResponseSchema = z.object({
  submittedAt: z.string(),
  guests: z.array(guestAttendanceSchema),
  answers: z.array(guestAnswerSchema),
});

export const guestInvitationSchema = z.object({
  weddingName: z.string(),
  householdName: z.string(),
  guests: z.array(guestInviteeSchema),
  questions: z.array(guestQuestionSchema),
  // языки сайта: первый — основной
  languages: z.array(z.string()),
  rsvpDeadline: z.string().nullable(),
  // срок ответа прошёл: ответ только читается
  closed: z.boolean(),
  response: guestResponseSchema.nullable(),
});

const plusOneNameSchema = textSchema.max(GUEST_NAME_MAX_LENGTH);

export const submitRsvpRequestSchema = z.object({
  guests: z
    .array(
      z.object({
        guestId: z.guid(),
        attendance: attendanceSchema,
        plusOne: z.boolean().optional(),
        plusOneName: z
          .union([z.literal(''), plusOneNameSchema])
          .transform((value) => value || null)
          .nullable()
          .optional(),
      }),
    )
    .max(GUESTS_PER_INVITATION_LIMIT),
  answers: z
    .array(
      z.object({
        questionId: z.guid(),
        guestId: z.guid().nullable().optional(),
        value: answerValueSchema,
      }),
    )
    .max(QUESTIONS_PER_WEDDING_LIMIT * GUESTS_PER_INVITATION_LIMIT),
});

// ---- админка: ответы по семьям ----

export const responseSummarySchema = z.object({
  // гостей в действующих приглашениях
  invitedGuests: z.number().int(),
  acceptedGuests: z.number().int(),
  declinedGuests: z.number().int(),
  noResponseGuests: z.number().int(),
  // «+1» у тех, кто придёт; к числу пришедших они прибавляются
  plusOnes: z.number().int(),
});

export const householdResponseSchema = z.object({
  invitationId: z.uuid(),
  householdId: z.uuid(),
  householdName: z.string(),
  status: invitationStatusSchema,
  submittedAt: z.string().nullable(),
  membersChanged: z.boolean(),
  guests: z.array(
    z.object({
      guestId: z.uuid(),
      firstName: z.string(),
      lastName: z.string().nullable(),
      isChild: z.boolean(),
      // null — гость ещё не ответил
      attendance: attendanceSchema.nullable(),
      plusOne: z.boolean(),
      plusOneName: z.string().nullable(),
    }),
  ),
  answers: z.array(guestAnswerSchema),
});

export const responsesOverviewSchema = z.object({
  summary: responseSummarySchema,
  // вопросы нужны, чтобы показать ответы; включая выключенные
  questions: z.array(
    guestQuestionSchema.extend({
      isActive: z.boolean(),
    }),
  ),
  households: z.array(householdResponseSchema),
});

export type Attendance = z.infer<typeof attendanceSchema>;
export type GuestInvitee = z.infer<typeof guestInviteeSchema>;
export type GuestQuestion = z.infer<typeof guestQuestionSchema>;
export type GuestAnswer = z.infer<typeof guestAnswerSchema>;
export type GuestAttendance = z.infer<typeof guestAttendanceSchema>;
export type GuestResponse = z.infer<typeof guestResponseSchema>;
export type GuestInvitation = z.infer<typeof guestInvitationSchema>;
export type SubmitRsvpRequest = z.infer<typeof submitRsvpRequestSchema>;
export type ResponseSummary = z.infer<typeof responseSummarySchema>;
export type HouseholdResponse = z.infer<typeof householdResponseSchema>;
export type ResponsesOverview = z.infer<typeof responsesOverviewSchema>;
