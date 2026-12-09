import { z } from 'zod';
import { eventDateSchema } from './wedding.js';

export const GUESTS_PER_INVITATION_LIMIT = 100;

export const invitationStatusSchema = z.enum(['DRAFT', 'SENT', 'OPENED', 'RESPONDED', 'REVOKED']);

// Токен в приглашении не отдаётся: ссылка запрашивается отдельно (ADR-02)
export const invitationSchema = z.object({
  id: z.uuid(),
  householdId: z.uuid(),
  status: invitationStatusSchema,
  sentAt: z.string().nullable(),
  openedAt: z.string().nullable(),
  respondedAt: z.string().nullable(),
  expiresAt: z.string().nullable(),
  createdAt: z.string(),
  // кто приглашён
  guestIds: z.array(z.uuid()),
  // после приглашения в семье меняли гостей и пара состав не подтвердила
  membersChanged: z.boolean(),
});

// без householdId приглашения получают все семьи, у которых их ещё нет
export const createInvitationsRequestSchema = z.object({
  householdId: z.guid().optional(),
});

export const updateInvitationRequestSchema = z.object({
  guestIds: z.array(z.guid()).min(1).max(GUESTS_PER_INVITATION_LIMIT).optional(),
  expiresAt: eventDateSchema.nullable().optional(),
});

export const invitationLinkSchema = z.object({
  url: z.string(),
});

export const invitationLinksItemSchema = z.object({
  invitationId: z.uuid(),
  householdId: z.uuid(),
  url: z.string(),
});

export type InvitationStatus = z.infer<typeof invitationStatusSchema>;
export type Invitation = z.infer<typeof invitationSchema>;
export type CreateInvitationsRequest = z.infer<typeof createInvitationsRequestSchema>;
export type UpdateInvitationRequest = z.infer<typeof updateInvitationRequestSchema>;
export type InvitationLink = z.infer<typeof invitationLinkSchema>;
export type InvitationLinksItem = z.infer<typeof invitationLinksItemSchema>;

// Статус, в который возвращается приглашение при восстановлении и новой ссылке (ADR-02)
export function invitationStatusFor(state: {
  responded: boolean;
  openedAt: Date | string | null;
  sentAt: Date | string | null;
}): Exclude<InvitationStatus, 'REVOKED'> {
  if (state.responded) return 'RESPONDED';
  if (state.openedAt) return 'OPENED';
  if (state.sentAt) return 'SENT';
  return 'DRAFT';
}
