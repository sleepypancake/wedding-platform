import { useMutation, useQueryClient } from '@tanstack/react-query';
import { acceptLinkMutation, logoutMutation } from '@wedding/api-client/react-query';
import { newPasswordSchema, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@wedding/contracts';
import type { FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { apiClient, ApiError } from '@/api';
import { AuthScreen } from '@/components/auth-screen';
import { TextField } from '@/components/fields';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/error-message';
import { formValues, useValidation } from '@/lib/use-validation';

const MESSAGES = {
  password: `Пароль: от ${PASSWORD_MIN_LENGTH} до ${PASSWORD_MAX_LENGTH} символов`,
  repeat: 'Пароли не совпадают',
};

const Invalid = () => (
  <AuthScreen title="Ссылка не действует">
    <p role="alert">
      Она уже использована, заменена новой или истекла. Попросите прислать новую ссылку.
    </p>
  </AuthScreen>
);

// Открытая страница: вход не нужен, всё решает токен из ссылки
export function AcceptLinkPage() {
  const token = useLocation().hash.slice(1);

  // key: другая ссылка в той же вкладке начинает форму заново
  return token ? <SetPassword key={token} token={token} /> : <Invalid />;
}

function SetPassword({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const validation = useValidation(MESSAGES);
  const accept = useMutation({
    ...acceptLinkMutation({ client: apiClient }),
    // использованный токен убирается из адресной строки и истории
    onSuccess: () => window.history.replaceState(window.history.state, '', '/accept-link'),
  });
  // в этом браузере мог быть открыт другой вход: он завершается по явному нажатию
  const logout = useMutation({
    ...logoutMutation({ client: apiClient }),
    onSuccess: () => {
      queryClient.removeQueries();
      void navigate('/login', { replace: true });
    },
  });

  if (accept.error instanceof ApiError && accept.error.status === 410) return <Invalid />;

  if (accept.isSuccess) {
    return (
      <AuthScreen title="Пароль задан">
        <p role="status">
          Войдите с почтой <span className="font-medium break-all">{accept.data.email}</span> и
          новым паролем.
        </p>
        {logout.isError && (
          <p role="alert" className="text-destructive">
            Не удалось выйти: API недоступен
          </p>
        )}
        <Button size="lg" onClick={() => logout.mutate({})} disabled={logout.isPending}>
          Перейти ко входу
        </Button>
      </AuthScreen>
    );
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const { password = '', repeat } = formValues(form);
    if (!newPasswordSchema.safeParse(password).success) {
      return validation.fail(form, ['password']);
    }
    if (password !== repeat) return validation.fail(form, ['repeat']);
    validation.fail(form, []);
    accept.mutate({ body: { token, password } });
  };

  return (
    <AuthScreen title="Задайте пароль">
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextField
          type="password"
          name="password"
          label="Новый пароль"
          required
          autoComplete="new-password"
          hint={`Не короче ${PASSWORD_MIN_LENGTH} символов`}
          error={validation.error('password')}
        />
        <TextField
          type="password"
          name="repeat"
          label="Повторите пароль"
          required
          autoComplete="new-password"
          error={validation.error('repeat')}
        />
        {accept.isError && (
          <p role="alert" className="text-destructive">
            {errorMessage(accept.error)}
          </p>
        )}
        <Button type="submit" size="lg" className="mt-1" disabled={accept.isPending}>
          {accept.isPending ? 'Сохраняем…' : 'Задать пароль'}
        </Button>
      </form>
    </AuthScreen>
  );
}
