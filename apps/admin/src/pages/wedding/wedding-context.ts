import type { MeWedding, Permission } from '@wedding/contracts';
import { useOutletContext } from 'react-router';

export interface WeddingContext {
  wedding: MeWedding;
  can: (permission: Permission) => boolean;
}

export const useWedding = () => useOutletContext<WeddingContext>();
