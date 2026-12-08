import { Injectable, NotFoundException, type PipeTransform } from '@nestjs/common';
import { z } from 'zod';

const idSchema = z.guid();

// Идентификатор из адреса: что не UUID, того нет (иначе база ответила бы ошибкой)
@Injectable()
export class IdPipe implements PipeTransform<unknown, string> {
  transform(value: unknown): string {
    const result = idSchema.safeParse(value);
    if (!result.success) throw new NotFoundException();
    return result.data;
  }
}
