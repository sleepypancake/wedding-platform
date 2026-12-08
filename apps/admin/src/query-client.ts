import { hashKey, MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { isUnauthorized } from '@/api';
import { sessionQuery } from '@/session';

export function createQueryClient(): QueryClient {
  // 401 от любого запроса: сессии больше нет. Она запрашивается заново,
  // и RequireSession уводит на вход.
  const dropSession = (error: unknown) => {
    if (isUnauthorized(error)) {
      void queryClient.resetQueries({ queryKey: sessionQuery.queryKey, exact: true });
    }
  };

  const queryClient: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        // свой 401 сессия обрабатывает сама, иначе запрос повторялся бы без конца
        if (query.queryHash !== hashKey(sessionQuery.queryKey)) dropSession(error);
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _result, mutation) => {
        // при входе 401 означает неверный пароль, а не потерю сессии
        if (!mutation.meta?.signIn) dropSession(error);
      },
    }),
    defaultOptions: {
      // networkMode: без сети показываем «API недоступен», а не бесконечное ожидание
      queries: { retry: false, networkMode: 'always' },
      mutations: { networkMode: 'always' },
    },
  });

  return queryClient;
}
