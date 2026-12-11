import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addWebsiteDomainMutation,
  deleteWebsiteDomainMutation,
  getWebsiteOptions,
  getWeddingOptions,
  listWebsiteDomainsOptions,
  listWebsiteDomainsQueryKey,
  makeWebsiteDomainPrimaryMutation,
  verifyWebsiteDomainMutation,
} from '@wedding/api-client/react-query';
import type { DnsTarget, Domain, DomainCheck } from '@wedding/contracts';
import { useState, type FormEvent } from 'react';
import { apiClient } from '@/api';
import { ConfirmDialog } from '@/components/dialogs';
import { TextField } from '@/components/fields';
import { QueryState } from '@/components/query-state';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { errorMessage } from '@/lib/error-message';
import { useWedding } from '@/pages/wedding/wedding-context';

// Блок «Адреса» раздела «Сайт» (ADR-01 плана site-domains): видят все участники, меняет только
// администратор платформы — от основного адреса зависят ссылки гостей
export function SiteAddresses() {
  const { wedding, can } = useWedding();
  const query = useQuery(
    listWebsiteDomainsOptions({ client: apiClient, path: { weddingId: wedding.id } }),
  );
  const manage = can('wedding.manage');

  return (
    <Card role="region" aria-labelledby="site-addresses-title">
      <CardHeader className="gap-1">
        <h3 id="site-addresses-title" className="font-heading text-xl font-semibold">
          Адреса
        </h3>
        <p className="text-muted-foreground">
          По этим адресам гости открывают сайт. Ссылки приглашений строятся от основного адреса
          {manage ? '' : '; менять адреса может администратор платформы'}.
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <QueryState query={query}>
          {(data) => (
            <>
              {data.baseDomain === null && manage && (
                <p role="note" className="rounded-lg bg-secondary px-3 py-2">
                  Домен платформы не задан (SITES_BASE_DOMAIN): поддомен сайта не создаётся, свой
                  домен не с чем сверить. Задайте домен платформы на сервере API.
                </p>
              )}
              {data.domains.length === 0 ? (
                <p className="text-muted-foreground">Адресов пока нет.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-border/60">
                  {data.domains.map((domain) => (
                    <AddressRow
                      key={domain.id}
                      domain={domain}
                      dnsTarget={data.dnsTarget}
                      manage={manage}
                    />
                  ))}
                </ul>
              )}
              {manage && <AddDomainForm dnsTarget={data.dnsTarget} />}
            </>
          )}
        </QueryState>
      </CardContent>
    </Card>
  );
}

// после изменения адресов перечитываются и сайт, и свадьба: у них основной адрес
function useAddressesChanged() {
  const { wedding } = useWedding();
  const queryClient = useQueryClient();
  const path = { weddingId: wedding.id };
  return () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: listWebsiteDomainsQueryKey({ client: apiClient, path }),
      }),
      queryClient.invalidateQueries({
        queryKey: getWebsiteOptions({ client: apiClient, path }).queryKey,
      }),
      queryClient.invalidateQueries({
        queryKey: getWeddingOptions({ client: apiClient, path }).queryKey,
      }),
    ]);
}

const CHECK_PROBLEMS: Record<NonNullable<DomainCheck['problem']>, string> = {
  NOT_FOUND:
    'Запись DNS не найдена. Изменения у регистратора иногда видны через несколько часов — проверьте позже',
  WRONG_TARGET: 'Запись DNS указывает не на сервер платформы. Исправьте её у регистратора',
};

// Какую запись создать у регистратора для своего домена
export function DnsHint({ hostname, target }: { hostname?: string; target: DnsTarget }) {
  const name = hostname ?? 'ваш домен';
  if (!target.cname && target.addresses.length === 0) {
    return <p className="text-muted-foreground">Адреса сервера платформы не заданы.</p>;
  }
  return (
    <div className="text-muted-foreground">
      <p>У регистратора домена создайте одну из записей для {name}:</p>
      <ul className="list-disc pl-5">
        {target.cname && (
          <li>
            CNAME → <code className="font-mono">{target.cname}</code> (для поддомена, например www)
          </li>
        )}
        {target.addresses.length > 0 && (
          <li>
            A/AAAA → <code className="font-mono">{target.addresses.join(', ')}</code>
          </li>
        )}
      </ul>
    </div>
  );
}

type Dialog = 'primary' | 'delete' | null;

function AddressRow({
  domain,
  dnsTarget,
  manage,
}: {
  domain: Domain;
  dnsTarget: DnsTarget;
  manage: boolean;
}) {
  const { wedding } = useWedding();
  const changed = useAddressesChanged();
  const [dialog, setDialog] = useState<Dialog>(null);
  const path = { weddingId: wedding.id, domainId: domain.id };

  const verify = useMutation({
    ...verifyWebsiteDomainMutation({ client: apiClient }),
    onSuccess: (check) => (check.ok ? changed() : undefined),
  });
  const primary = useMutation({
    ...makeWebsiteDomainPrimaryMutation({ client: apiClient }),
    onSuccess: async () => {
      setDialog(null);
      await changed();
    },
  });
  const remove = useMutation({
    ...deleteWebsiteDomainMutation({ client: apiClient }),
    onSuccess: async () => {
      setDialog(null);
      await changed();
    },
  });

  const verified = domain.verifiedAt !== null;
  const check = verify.data;

  return (
    <li className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={domain.url}
          target="_blank"
          rel="noreferrer"
          className="font-semibold break-all text-primary underline-offset-4 hover:underline"
        >
          {domain.hostname}
        </a>
        {domain.isPrimary && <StatusBadge tone="festive">основной</StatusBadge>}
        <StatusBadge tone={verified ? 'success' : 'neutral'}>
          {verified ? 'проверен' : 'ждёт проверки'}
        </StatusBadge>
        <span className="text-sm text-muted-foreground">
          {domain.kind === 'SUBDOMAIN' ? 'поддомен платформы' : 'свой домен'}
        </span>
      </div>
      {manage && !verified && <DnsHint hostname={domain.hostname} target={dnsTarget} />}
      {check && !check.ok && check.problem && (
        <p role="alert" className="text-destructive">
          {CHECK_PROBLEMS[check.problem]}
        </p>
      )}
      {check?.ok && <p role="status">Адрес проверен: запись DNS указывает на платформу</p>}
      {verify.isError && (
        <p role="alert" className="text-destructive">
          {errorMessage(verify.error, {
            409: 'Не заданы домен платформы и адреса сервера: проверить не с чем',
          })}
        </p>
      )}
      {manage && (
        <div className="flex flex-wrap gap-2">
          {domain.kind === 'CUSTOM' && (
            <Button
              variant="outline"
              size="sm"
              disabled={verify.isPending}
              aria-label={`Проверить: ${domain.hostname}`}
              onClick={() => verify.mutate({ path })}
            >
              {verify.isPending ? 'Проверяем…' : 'Проверить'}
            </Button>
          )}
          {verified && !domain.isPrimary && (
            <Button
              variant="outline"
              size="sm"
              aria-label={`Сделать основным: ${domain.hostname}`}
              onClick={() => {
                primary.reset();
                setDialog('primary');
              }}
            >
              Сделать основным
            </Button>
          )}
          {!domain.isPrimary && (
            <Button
              variant="outline"
              size="sm"
              aria-label={`Удалить: ${domain.hostname}`}
              onClick={() => {
                remove.reset();
                setDialog('delete');
              }}
            >
              Удалить
            </Button>
          )}
        </div>
      )}
      {dialog === 'primary' && (
        <ConfirmDialog
          title={`Сделать основным ${domain.hostname}?`}
          description="Ссылки приглашений поменяются; старые продолжат работать и будут вести на новый адрес."
          confirmLabel="Сделать основным"
          pending={primary.isPending}
          error={
            primary.isError
              ? errorMessage(primary.error, { 409: 'Сначала проверьте адрес' })
              : undefined
          }
          onClose={() => setDialog(null)}
          onConfirm={() => primary.mutate({ path })}
        />
      )}
      {dialog === 'delete' && (
        <ConfirmDialog
          title={`Удалить адрес ${domain.hostname}?`}
          description="Гости больше не откроют сайт по этому адресу, ссылки с ним перестанут работать."
          confirmLabel="Удалить"
          destructive
          pending={remove.isPending}
          error={
            remove.isError
              ? errorMessage(remove.error, { 409: 'Основной адрес удалить нельзя' })
              : undefined
          }
          onClose={() => setDialog(null)}
          onConfirm={() => remove.mutate({ path })}
        />
      )}
    </li>
  );
}

function AddDomainForm({ dnsTarget }: { dnsTarget: DnsTarget }) {
  const { wedding } = useWedding();
  const changed = useAddressesChanged();
  const [value, setValue] = useState('');
  const add = useMutation({
    ...addWebsiteDomainMutation({ client: apiClient }),
    onSuccess: async () => {
      setValue('');
      await changed();
    },
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (value.trim() === '') return;
    add.mutate({ path: { weddingId: wedding.id }, body: { hostname: value.trim() } });
  };

  return (
    <form
      noValidate
      onSubmit={submit}
      className="flex flex-col gap-2 border-t border-border/60 pt-4"
    >
      <TextField
        name="hostname"
        label="Свой домен"
        autoCapitalize="none"
        spellCheck={false}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        hint="Без https:// и пути, например anna-i-petr.example.test. После добавления — запись DNS и «Проверить»"
        error={
          add.isError
            ? errorMessage(add.error, {
                400: 'Нужен адрес вида example.test: без https://, пути и порта',
                409: 'Адрес уже занят или у сайта слишком много адресов',
              })
            : undefined
        }
      />
      <DnsHint target={dnsTarget} />
      <Button type="submit" variant="outline" className="self-start" disabled={add.isPending}>
        {add.isPending ? 'Добавляем…' : 'Добавить адрес'}
      </Button>
    </form>
  );
}
