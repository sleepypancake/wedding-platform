import { useQuery } from '@tanstack/react-query';
import { Navigate, Outlet } from 'react-router';
import { isUnauthorized } from '@/api';
import { Button } from '@/components/ui/button';
import { sessionQuery } from '@/session';

// Пускает дальше только с сессией; решает всегда API, здесь лишь показ
export function RequireSession() {
  const { data, error, refetch } = useQuery(sessionQuery);

  if (isUnauthorized(error)) return <Navigate to="/login" replace />;
  if (data) return <Outlet context={data} />;

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4 p-4">
      {error ? (
        <>
          <p role="alert" className="text-destructive">
            API недоступен
          </p>
          <Button variant="outline" onClick={() => void refetch()}>
            Повторить
          </Button>
        </>
      ) : (
        <p role="status">Проверяем вход…</p>
      )}
    </main>
  );
}
