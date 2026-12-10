import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { loginMutation } from '@wedding/api-client/react-query';
import { loginRequestSchema } from '@wedding/contracts';
import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router';
import { apiClient, ApiError } from '@/api';
import { Ornament } from '@/components/ornament';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { sessionQuery } from '@/session';

const FIELD_ERRORS = { email: 'Укажите email', password: 'Введите пароль' };
type Field = keyof typeof FIELD_ERRORS;

function failureMessage(error: unknown): string {
  const status = error instanceof ApiError ? error.status : undefined;

  if (status === 401) return 'Неверный email или пароль';
  if (status === 429) return 'Слишком много попыток входа. Попробуйте позже';
  return 'API недоступен. Попробуйте ещё раз';
}

export function LoginPage() {
  const queryClient = useQueryClient();
  const session = useQuery(sessionQuery);
  const [invalid, setInvalid] = useState<Field[]>([]);
  const login = useMutation({
    ...loginMutation({ client: apiClient }),
    meta: { signIn: true },
    onSuccess: async (me) => {
      // начатый до входа запрос сессии не должен перезаписать ответ своим 401
      await queryClient.cancelQueries({ queryKey: sessionQuery.queryKey });
      queryClient.setQueryData(sessionQuery.queryKey, me);
    },
  });

  // и после входа, и при открытии с действующей сессией
  if (session.isSuccess) return <Navigate to="/" replace />;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const result = loginRequestSchema.safeParse(Object.fromEntries(new FormData(form)));

    if (!result.success) {
      const fields = result.error.issues.map((issue) => issue.path[0] as Field);
      setInvalid(fields);
      login.reset();
      form.querySelector<HTMLInputElement>(`[name="${fields[0]}"]`)?.focus();
      return;
    }

    setInvalid([]);
    login.mutate({ body: result.data });
  };

  const field = (name: Field) => ({
    id: name,
    name,
    required: true,
    'aria-invalid': invalid.includes(name),
    'aria-describedby': invalid.includes(name) ? `${name}-error` : undefined,
  });

  const fieldError = (name: Field) =>
    invalid.includes(name) && (
      <p id={`${name}-error`} role="alert" className="text-destructive">
        {FIELD_ERRORS[name]}
      </p>
    );

  return (
    <main className="paper-wash flex min-h-svh flex-col items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="justify-items-center gap-2 text-center">
          <p className="text-xs font-semibold tracking-[0.2em] text-muted-foreground uppercase">
            Wedding Platform
          </p>
          <h1 className="font-heading text-[2rem] leading-tight font-semibold">Вход в админку</h1>
          <Ornament />
        </CardHeader>
        <CardContent>
          <form noValidate onSubmit={submit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="email">Email</Label>
              <Input {...field('email')} type="email" autoComplete="username" />
              {fieldError('email')}
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">Пароль</Label>
              <Input {...field('password')} type="password" autoComplete="current-password" />
              {fieldError('password')}
            </div>
            {login.isError && (
              <p role="alert" className="text-destructive">
                {failureMessage(login.error)}
              </p>
            )}
            <Button type="submit" size="lg" className="mt-1" disabled={login.isPending}>
              {login.isPending ? 'Входим…' : 'Войти'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
