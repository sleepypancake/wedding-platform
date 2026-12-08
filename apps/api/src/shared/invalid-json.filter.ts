import { BadRequestException, Catch, type ArgumentsHost } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';

// Текст ошибки разбора JSON содержит кусок тела запроса, а в нём может быть пароль
@Catch(BadRequestException)
export class InvalidJsonFilter extends BaseExceptionFilter {
  override catch(exception: BadRequestException, host: ArgumentsHost): void {
    const isParseError = exception.cause instanceof SyntaxError;

    super.catch(
      isParseError ? new BadRequestException('Некорректный JSON в теле запроса') : exception,
      host,
    );
  }
}
