import { useMutation, useQueryClient } from '@tanstack/react-query';
import { logoutMutation } from '@wedding/api-client/react-query';
import type { MeResponse } from '@wedding/contracts';
import { Link, Outlet, useNavigate, useOutletContext } from 'react-router';
import { apiClient } from '@/api';
import { Button } from '@/components/ui/button';

// Общий каркас страниц после входа: название, кто вошёл и выход
export function AppLayout() {
  const me = useOutletContext<MeResponse>();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const logout = useMutation({
    ...logoutMutation({ client: apiClient }),
    onSuccess: () => {
      // данные вышедшего пользователя не должны достаться следующему
      queryClient.removeQueries();
      void navigate('/login', { replace: true });
    },
  });

  return (
    <div className="mx-auto flex min-h-svh w-full max-w-3xl flex-col gap-6 p-4">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
        <Link to="/" className="text-lg font-semibold">
          Wedding Platform
        </Link>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="break-all text-muted-foreground">{me.email}</span>
          <Button variant="outline" onClick={() => logout.mutate({})} disabled={logout.isPending}>
            {logout.isPending ? 'Выходим…' : 'Выйти'}
          </Button>
        </div>
        {logout.isError && (
          <p role="alert" className="w-full text-destructive">
            Не удалось выйти: API недоступен
          </p>
        )}
      </header>
      <main className="flex flex-col gap-6">
        <Outlet context={me} />
      </main>
    </div>
  );
}
