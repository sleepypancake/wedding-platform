import type { Household, Invitation, InvitationStatus } from '@wedding/contracts';

export const INVITATION_STATUS_NAMES: Record<InvitationStatus, string> = {
  DRAFT: 'Не отправлено',
  SENT: 'Отправлено',
  OPENED: 'Ссылку открыли',
  RESPONDED: 'Ответили',
  REVOKED: 'Отозвано',
};

// Действующее приглашение семьи, а если его нет — последнее отозванное (его можно восстановить)
export function invitationOf(household: Household, invitations: Invitation[]): Invitation | null {
  const own = invitations.filter(({ householdId }) => householdId === household.id);
  const active = own.find(({ status }) => status !== 'REVOKED');
  if (active) return active;

  return own.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
}

// Буфер обмена бывает недоступен (нет разрешения, не защищённый адрес): тогда ссылку копируют вручную
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
