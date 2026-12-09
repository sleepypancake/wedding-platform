import { useQuery } from '@tanstack/react-query';
import { getResponsesOptions, getWeddingOptions } from '@wedding/api-client/react-query';
import type { HouseholdResponse, ResponsesOverview } from '@wedding/contracts';
import { useState } from 'react';
import { apiClient } from '@/api';
import { ExportDialog } from '@/components/export-dialog';
import { NativeSelectField } from '@/components/fields';
import { QueryState } from '@/components/query-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { formatDateTime } from '@/lib/event-date';
import { buildResponsesFile } from '@/lib/export/responses';
import { INVITATION_STATUS_NAMES } from '@/lib/invitations';
import {
  RESPONSE_FILTERS,
  formatAnswer,
  matchesFilter,
  summaryItems,
  textOf,
  type ResponseFilter,
} from '@/lib/responses';
import { useWedding } from '@/pages/wedding/wedding-context';

export function ResponsesPage() {
  const { can } = useWedding();

  return can('guests.view') ? <Responses /> : <p role="alert">Нет доступа</p>;
}

function Responses() {
  const { wedding } = useWedding();
  const weddingId = wedding.id;
  const settings = useQuery(getWeddingOptions({ client: apiClient, path: { weddingId } }));
  const responses = useQuery(getResponsesOptions({ client: apiClient, path: { weddingId } }));
  const [filter, setFilter] = useState<ResponseFilter>('all');

  return (
    <section aria-labelledby="responses-title" className="flex flex-col gap-4">
      <h2 id="responses-title" className="text-lg font-medium">
        Ответы гостей
      </h2>
      <QueryState query={settings}>
        {({ languages }) => (
          <QueryState query={responses}>
            {(overview) =>
              overview.households.length === 0 ? (
                <p>Приглашений пока нет. Создайте их на вкладке «Приглашения»</p>
              ) : (
                <>
                  <ExportButton overview={overview} languages={languages} />
                  <Summary summary={overview.summary} />
                  <NativeSelectField
                    label="Показать"
                    value={filter}
                    onChange={(event) => setFilter(event.target.value as ResponseFilter)}
                  >
                    {RESPONSE_FILTERS.map(({ value, label }) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </NativeSelectField>
                  <Households overview={overview} languages={languages} filter={filter} />
                </>
              )
            }
          </QueryState>
        )}
      </QueryState>
    </section>
  );
}

function ExportButton({
  overview,
  languages,
}: {
  overview: ResponsesOverview;
  languages: string[];
}) {
  const { wedding } = useWedding();
  const [open, setOpen] = useState(false);

  return (
    <>
      <div>
        <Button variant="outline" onClick={() => setOpen(true)}>
          Выгрузить
        </Button>
      </div>
      {open && (
        <ExportDialog
          title="Выгрузить ответы"
          kind="Ответы"
          weddingName={wedding.name}
          note="имена, ответы и заметки"
          build={(format) => buildResponsesFile(overview, languages, format)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function Summary({ summary }: { summary: ResponsesOverview['summary'] }) {
  const items = summaryItems(summary);

  return (
    <dl aria-label="Сводка" className="grid grid-cols-2 gap-3 sm:grid-cols-5">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-lg border p-3">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="text-2xl font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Households({
  overview,
  languages,
  filter,
}: {
  overview: ResponsesOverview;
  languages: string[];
  filter: ResponseFilter;
}) {
  const shown = overview.households.filter((household) => matchesFilter(household, filter));
  if (shown.length === 0) return <p role="status">Таких семей нет</p>;

  return (
    <ul className="flex flex-col gap-4">
      {shown.map((household) => (
        <li key={household.invitationId}>
          <HouseholdCard household={household} overview={overview} languages={languages} />
        </li>
      ))}
    </ul>
  );
}

function HouseholdCard({
  household,
  overview,
  languages,
}: {
  household: HouseholdResponse;
  overview: ResponsesOverview;
  languages: string[];
}) {
  const nameOf = (guestId: string | null) => {
    const guest = household.guests.find((item) => item.guestId === guestId);
    return guest ? [guest.firstName, guest.lastName].filter(Boolean).join(' ') : '';
  };

  return (
    <Card>
      <CardHeader>
        <h3 className="text-base font-medium break-words">{household.householdName}</h3>
        <p className="text-muted-foreground">
          {INVITATION_STATUS_NAMES[household.status]}
          {household.submittedAt ? ` · ответ от ${formatDateTime(household.submittedAt)}` : ''}
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {household.membersChanged && (
          <p role="status" className="rounded-lg border p-3">
            После приглашения состав семьи изменился. Подтвердите его на вкладке «Приглашения».
          </p>
        )}
        <ul className="flex flex-col gap-1">
          {household.guests.map((guest) => (
            <li key={guest.guestId}>
              <strong>{nameOf(guest.guestId)}</strong>
              {guest.isChild ? ' (ребёнок)' : ''}:{' '}
              {guest.attendance === null
                ? 'не ответил'
                : guest.attendance === 'ACCEPTED'
                  ? 'придёт'
                  : 'не придёт'}
              {guest.plusOne ? `, с парой${guest.plusOneName ? `: ${guest.plusOneName}` : ''}` : ''}
            </li>
          ))}
        </ul>
        {household.answers.length > 0 && (
          <dl className="flex flex-col gap-2">
            {household.answers.map((answer) => {
              const question = overview.questions.find(({ id }) => id === answer.questionId);
              if (!question) return null;
              const who = answer.guestId ? ` — ${nameOf(answer.guestId)}` : '';
              return (
                <div key={`${answer.questionId}:${answer.guestId ?? ''}`}>
                  <dt className="text-muted-foreground">
                    {textOf(question.label, languages)}
                    {who}
                    {question.isActive ? '' : ' (вопрос выключен)'}
                  </dt>
                  <dd className="break-words whitespace-pre-line">
                    {formatAnswer(question, answer.value, languages)}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
      </CardContent>
    </Card>
  );
}
