import { getHealth } from '@wedding/api-client';
import { useEffect, useState } from 'react';
import { apiClient } from '@/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';

type Status = 'loading' | 'ok' | 'unavailable';

const MESSAGES: Record<Status, string> = {
  loading: 'Проверяем API…',
  ok: 'API работает',
  unavailable: 'API недоступен',
};

export function ApiStatus() {
  const [status, setStatus] = useState<Status>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let outdated = false;
    const show = (next: Status) => {
      if (!outdated) setStatus(next);
    };

    void getHealth({ client: apiClient }).then(
      ({ data }) => show(data?.status === 'ok' ? 'ok' : 'unavailable'),
      () => show('unavailable'),
    );

    return () => {
      outdated = true;
    };
  }, [attempt]);

  const retry = () => {
    setStatus('loading');
    setAttempt((value) => value + 1);
  };

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>Состояние API</CardTitle>
      </CardHeader>
      <CardContent>
        <p role="status" className={status === 'unavailable' ? 'text-destructive' : undefined}>
          {MESSAGES[status]}
        </p>
      </CardContent>
      <CardFooter>
        <Button variant="outline" onClick={retry} disabled={status === 'loading'}>
          Проверить снова
        </Button>
      </CardFooter>
    </Card>
  );
}
