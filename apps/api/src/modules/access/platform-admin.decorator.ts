import { SetMetadata } from '@nestjs/common';

export const PLATFORM_ADMIN_ONLY = 'access:platform-admin';

// Для действий вне конкретной свадьбы: маршрут без :weddingId (ADR-02 свадеб)
export const PlatformAdminOnly = () => SetMetadata(PLATFORM_ADMIN_ONLY, true);
