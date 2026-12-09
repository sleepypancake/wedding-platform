import type { IncomingMessage } from 'node:http';
import {
  BadRequestException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';

// Тело запроса как есть, не больше limit байт. Нужно для загрузки фото: файл идёт в теле
// запроса без обёртки (ADR-02), а стандартные разборщики Nest такое тело не читают.
export function readBody(request: IncomingMessage, limit: number): Promise<Buffer> {
  const declared = Number(request.headers['content-length']);
  if (Number.isFinite(declared) && declared > limit) {
    return Promise.reject(new PayloadTooLargeException());
  }

  // Тело с типом application/json или form-urlencoded уже прочитал разборщик Nest: «end» не
  // придёт, и запрос завис бы. Файл фото таким типом быть не может.
  if (request.readableEnded) return Promise.reject(new UnsupportedMediaTypeException());

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let finished = false;

    const finish = (action: () => void) => {
      if (finished) return;
      finished = true;
      request.off('data', onData);
      request.off('end', onEnd);
      request.off('error', onError);
      request.off('aborted', onError);
      action();
    };
    const onData = (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        // остаток тела Node выбросит сам, когда ответ будет отправлен
        finish(() => reject(new PayloadTooLargeException()));
        return;
      }
      chunks.push(chunk);
    };
    const onEnd = () => finish(() => resolve(Buffer.concat(chunks)));
    const onError = () => finish(() => reject(new BadRequestException('Загрузка прервана')));

    request.on('data', onData);
    request.on('end', onEnd);
    request.on('error', onError);
    request.on('aborted', onError);
  });
}
