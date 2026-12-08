import { SetMetadata } from '@nestjs/common';

export const PUBLIC_ROUTE = 'auth:public';

// Всё API закрыто по умолчанию: открытый маршрут помечается явно
export const Public = () => SetMetadata(PUBLIC_ROUTE, true);
