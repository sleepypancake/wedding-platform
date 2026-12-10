import { useMutation, useQueryClient } from '@tanstack/react-query';
import { logoutMutation } from '@wedding/api-client/react-query';
import type { MeResponse } from '@wedding/contracts';
import { Link, Outlet, useNavigate, useOutletContext } from 'react-router';
import { apiClient } from '@/api';
import { Ornament } from '@/components/ornament';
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
    <div className="mx-auto flex min-h-svh w-full max-w-[75rem] flex-col gap-8 px-4 pt-4 pb-12 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border/70 pb-3">
        <Link
          to="/"
          className="flex items-center gap-2 rounded-md font-heading text-2xl font-semibold tracking-wide outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          <Ornament className="hidden w-16 sm:block" />
          Wedding Platform
        </Link>
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <span className="text-sm break-all text-muted-foreground">{me.email}</span>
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
