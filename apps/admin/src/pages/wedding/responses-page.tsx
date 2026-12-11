import { useQuery } from '@tanstack/react-query';
import { getResponsesOptions, getWeddingOptions } from '@wedding/api-client/react-query';
import type { HouseholdResponse, ResponsesOverview } from '@wedding/contracts';
import { useState } from 'react';
import { apiClient } from '@/api';
import { EmptyState } from '@/components/empty-state';
import { ExportDialog } from '@/components/export-dialog';
import { NativeSelectField } from '@/components/fields';
import { PageHeader } from '@/components/page-header';
import { QueryState } from '@/components/query-state';
import { StatusBadge } from '@/components/status-badge';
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
import { INVITATION_STATUS_TONES } from '@/lib/status-tones';
import { RsvpAnswerDialog, RsvpHistoryDialog } from '@/pages/wedding/rsvp-dialogs';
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
      <PageHeader as="h2" id="responses-title" title="Ответы гостей" />
      <QueryState query={settings}>
        {({ languages, rsvpDeadline }) => (
          <QueryState query={responses}>
            {(overview) =>
              overview.households.length === 0 ? (
                <EmptyState
                  title="Приглашений пока нет"
                  hint="Создайте их на вкладке «Приглашения»"
                />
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
                  <Households
                    overview={overview}
                    languages={languages}
                    rsvpDeadline={rsvpDeadline}
                    filter={filter}
                  />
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
        <div key={label} className="rounded-xl bg-card p-3 shadow-card ring-1 ring-border/50">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="font-heading text-3xl font-semibold lining-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

interface CardData {
  overview: ResponsesOverview;
  languages: string[];
  rsvpDeadline: string | null;
}

function Households({ filter, ...data }: CardData & { filter: ResponseFilter }) {
  const { overview } = data;
  const shown = overview.households.filter((household) => matchesFilter(household, filter));
  if (shown.length === 0) return <p role="status">Таких семей нет</p>;

  return (
    <ul className="flex flex-col gap-4">
      {shown.map((household) => (
        <li key={household.invitationId}>
          <HouseholdCard household={household} {...data} />
        </li>
      ))}
    </ul>
  );
}

function HouseholdCard({ household, ...data }: CardData & { household: HouseholdResponse }) {
  const { overview, languages } = data;
  const { can } = useWedding();
  const [dialog, setDialog] = useState<'answer' | 'history' | null>(null);
  const answered = household.submittedAt !== null;
  const answerLabel = answered ? 'Изменить ответ' : 'Ответить за гостей';
  const nameOf = (guestId: string | null) => {
    const guest = household.guests.find((item) => item.guestId === guestId);
    return guest ? [guest.firstName, guest.lastName].filter(Boolean).join(' ') : '';
  };

  return (
    <Card>
      <CardHeader>
        <h3 className="text-xl font-semibold break-words">{household.householdName}</h3>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
          <StatusBadge tone={INVITATION_STATUS_TONES[household.status]}>
            {INVITATION_STATUS_NAMES[household.status]}
          </StatusBadge>
          {household.submittedAt && <span>ответ от {formatDateTime(household.submittedAt)}</span>}
        </p>
        <div className="flex flex-wrap gap-2">
          {can('guests.edit') && (
            <Button
              variant="outline"
              size="sm"
              aria-label={`${answerLabel}: ${household.householdName}`}
              onClick={() => setDialog('answer')}
            >
              {answerLabel}
            </Button>
          )}
          {answered && (
            <Button
              variant="ghost"
              size="sm"
              aria-label={`История: ${household.householdName}`}
              onClick={() => setDialog('history')}
            >
              История
            </Button>
          )}
        </div>
        {dialog === 'answer' && (
          <RsvpAnswerDialog household={household} {...data} onClose={() => setDialog(null)} />
        )}
        {dialog === 'history' && (
          <RsvpHistoryDialog
            household={household}
            overview={overview}
            languages={languages}
            onClose={() => setDialog(null)}
          />
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {household.membersChanged && (
          <p role="status" className="rounded-lg border border-ornament/60 bg-secondary/50 p-3">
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
