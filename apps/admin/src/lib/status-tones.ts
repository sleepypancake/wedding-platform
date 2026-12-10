import type { InvitationStatus, ModerationStatus, WeddingStatus } from '@wedding/contracts';

// Оттенок значка статуса. Цвет только помогает: рядом всегда текст статуса
export type StatusTone = 'neutral' | 'success' | 'muted' | 'danger' | 'festive';

export const WEDDING_STATUS_TONES: Record<WeddingStatus, StatusTone> = {
  DRAFT: 'neutral',
  ACTIVE: 'success',
  ARCHIVED: 'muted',
};

export const INVITATION_STATUS_TONES: Record<InvitationStatus, StatusTone> = {
  DRAFT: 'neutral',
  SENT: 'neutral',
  OPENED: 'festive',
  RESPONDED: 'success',
  REVOKED: 'muted',
};

export const PHOTO_STATUS_TONES: Record<ModerationStatus, StatusTone> = {
  PENDING: 'festive',
  APPROVED: 'success',
  REJECTED: 'danger',
};
