import { useMutation, useQueryClient } from '@tanstack/react-query';
import { logoutMutation } from '@wedding/api-client/react-query';
import type { AccessRole, MeResponse } from '@wedding/contracts';
import { useNavigate, useOutletContext } from 'react-router';
import { apiClient } from '@/api';
import { ApiStatus } from '@/api-status';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';

const ROLE_NAMES: Record<AccessRole, string> = {
  COUPLE: 'Пара',
  PLANNER: 'Организатор',
  PLATFORM_ADMIN: 'Администратор платформы',
};

export function HomePage() {
  const { email, weddings } = useOutletContext<MeResponse>();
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
    <main className="mx-auto flex min-h-svh w-full max-w-sm flex-col justify-center gap-6 p-4">
      <header className="flex flex-col items-start gap-2">
        <h1 className="text-2xl font-semibold">Wedding Platform</h1>
        <p className="break-all text-muted-foreground">{email}</p>
        <Button variant="outline" onClick={() => logout.mutate({})} disabled={logout.isPending}>
          {logout.isPending ? 'Выходим…' : 'Выйти'}
        </Button>
        {logout.isError && (
          <p role="alert" className="text-destructive">
            Не удалось выйти: API недоступен
          </p>
        )}
      </header>
      <Card>
        <CardHeader>
          <h2 className="text-base font-medium">Мои свадьбы</h2>
        </CardHeader>
        <CardContent>
          {weddings.length === 0 ? (
            <p>Свадеб пока нет</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {weddings.map((wedding) => (
                <li key={wedding.id} className="flex flex-col">
                  <span className="font-medium break-words">{wedding.name}</span>
                  <span className="text-muted-foreground">{ROLE_NAMES[wedding.role]}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <ApiStatus />
    </main>
  );
}
