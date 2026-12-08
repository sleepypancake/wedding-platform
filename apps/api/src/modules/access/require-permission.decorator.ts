import { Reflector } from '@nestjs/core';
import type { Permission } from '@wedding/contracts';

// @RequirePermission('guests.view') на маршруте с :weddingId
export const RequirePermission = Reflector.createDecorator<Permission>();
