import { getMeOptions } from '@wedding/api-client/react-query';
import { apiClient } from '@/api';

// Единственный источник сведений о входе: GET /auth/me
export const sessionQuery = getMeOptions({ client: apiClient });
