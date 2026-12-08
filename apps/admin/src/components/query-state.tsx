import type { ReactNode } from 'react';
import { ApiError } from '@/api';
import { Button } from '@/components/ui/button';

// Загрузка, ошибка и «нет доступа» одинаково на всех страницах
export function QueryState<T>({
  query: { data, error, refetch },
  children,
}: {
  query: { data: T | undefined; error: unknown; refetch: () => unknown };
  children: (data: T) => ReactNode;
}) {
  const status = error instanceof ApiError ? error.status : undefined;

  // отказ в доступе важнее уже загруженных данных
  if (status === 403) return <p role="alert">Нет доступа</p>;
  if (status === 404) return <p role="alert">Не найдено</p>;
  if (data !== undefined) return children(data);
  if (!error) return <p role="status">Загружаем…</p>;

  return (
    <div className="flex flex-col items-start gap-2">
      <p role="alert" className="text-destructive">
        API недоступен
      </p>
      <Button variant="outline" onClick={() => void refetch()}>
        Повторить
      </Button>
    </div>
  );
}
