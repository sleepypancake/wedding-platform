import { useState } from 'react';
import type { MeResponse } from '@wedding/contracts';
import { Link, useOutletContext } from 'react-router';
import { ApiStatus } from '@/api-status';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ROLE_NAMES, STATUS_NAMES } from '@/lib/labels';
import { CreateWeddingDialog } from '@/pages/create-wedding-dialog';

export function HomePage() {
  const { weddings, isPlatformAdmin } = useOutletContext<MeResponse>();
  const [creating, setCreating] = useState(false);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Мои свадьбы</h1>
        {isPlatformAdmin && <Button onClick={() => setCreating(true)}>Новая свадьба</Button>}
      </div>
      <Card>
        <CardContent>
          {weddings.length === 0 ? (
            <p>Свадеб пока нет</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {weddings.map((wedding) => (
                <li key={wedding.id} className="flex flex-col items-start">
                  <Link
                    to={`/weddings/${wedding.id}`}
                    className="font-medium break-words underline underline-offset-4"
                  >
                    {wedding.name}
                  </Link>
                  <span className="text-muted-foreground">
                    {ROLE_NAMES[wedding.role]}
                    {wedding.status === 'ARCHIVED' && ` · ${STATUS_NAMES.ARCHIVED}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <ApiStatus />
      {creating && <CreateWeddingDialog onClose={() => setCreating(false)} />}
    </>
  );
}
