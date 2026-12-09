import type { ReactNode } from 'react';
import { Document } from '@/components/document';
import { inviteMetadata } from '@/lib/invite/metadata';

export const metadata = inviteMetadata;

// Язык в адресе не указан: страница сама выберет его по цепочке ADR-05 и поправит lang
export default function InviteLayout({ children }: { children: ReactNode }) {
  return <Document lang="ru">{children}</Document>;
}
