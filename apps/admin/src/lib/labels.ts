import type { AccessRole, WeddingRole, WeddingStatus } from '@wedding/contracts';

export const ROLE_NAMES: Record<AccessRole, string> = {
  COUPLE: 'Пара',
  PLANNER: 'Организатор',
  PLATFORM_ADMIN: 'Администратор платформы',
};

export const WEDDING_ROLE_ITEMS: { value: WeddingRole; label: string }[] = [
  { value: 'COUPLE', label: ROLE_NAMES.COUPLE },
  { value: 'PLANNER', label: ROLE_NAMES.PLANNER },
];

export const STATUS_NAMES: Record<WeddingStatus, string> = {
  DRAFT: 'Черновик',
  ACTIVE: 'Активна',
  ARCHIVED: 'В архиве',
};
