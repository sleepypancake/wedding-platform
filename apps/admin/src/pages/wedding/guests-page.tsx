import { useQuery } from '@tanstack/react-query';
import { listHouseholdsOptions } from '@wedding/api-client/react-query';
import { isSolo, type Guest, type Household } from '@wedding/contracts';
import { useState } from 'react';
import { apiClient } from '@/api';
import { TextField } from '@/components/fields';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { QueryState } from '@/components/query-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table';
import { countGuests, guestName, searchHouseholds, soloNotes } from '@/lib/guest-list';
import { GuestDialogs, type GuestDialog } from '@/pages/wedding/guest-dialogs';
import { ExportDialog } from '@/components/export-dialog';
import { buildGuestsFile } from '@/lib/export/guests';
import { ImportDialog } from '@/pages/wedding/import-dialog';
import { useWedding } from '@/pages/wedding/wedding-context';

export function GuestsPage() {
  const { can } = useWedding();

  return can('guests.view') ? <Guests /> : <p role="alert">Нет доступа</p>;
}

function Guests() {
  const { wedding, can } = useWedding();
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState<GuestDialog | null>(null);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const query = useQuery(
    listHouseholdsOptions({ client: apiClient, path: { weddingId: wedding.id } }),
  );
  const canEdit = can('guests.edit');

  return (
    <section aria-labelledby="guests-title" className="flex flex-col gap-5">
      <PageHeader
        as="h2"
        id="guests-title"
        title="Гости"
        actions={
          query.data && (
            <>
              {canEdit && (
                <>
                  <Button onClick={() => setDialog({ kind: 'add-guest' })}>Добавить гостя</Button>
                  <Button variant="outline" onClick={() => setDialog({ kind: 'add-household' })}>
                    Добавить семью
                  </Button>
                  <Button variant="outline" onClick={() => setImporting(true)}>
                    Импорт
                  </Button>
                </>
              )}
              {query.data.length > 0 && (
                <Button variant="outline" onClick={() => setExporting(true)}>
                  Выгрузить
                </Button>
              )}
            </>
          )
        }
      />
      <QueryState query={query}>
        {(households) => {
          if (households.length === 0) return <EmptyState title="Гостей пока нет" />;

          const total = countGuests(households);
          const solo = households.filter(isSolo).length;
          const found = searchHouseholds(households, search);

          return (
            <>
              <p className="text-muted-foreground">
                Гостей: {total.guests}, из них детей: {total.children}. Семей:{' '}
                {households.length - solo}
                {solo > 0 && `. Отдельных гостей: ${solo}`}
              </p>
              <TextField
                type="search"
                label="Поиск по имени"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              {found.length === 0 ? (
                <p role="status">Никого не нашлось</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {found.map((household) => (
                    <li key={household.id}>
                      {isSolo(household) ? (
                        <SoloCard household={household} canEdit={canEdit} onOpen={setDialog} />
                      ) : (
                        <HouseholdCard household={household} canEdit={canEdit} onOpen={setDialog} />
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </>
          );
        }}
      </QueryState>
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
      {exporting && query.data && (
        <ExportDialog
          title="Выгрузить гостей"
          kind="Гости"
          weddingName={wedding.name}
          note="имена, контакты и заметки"
          build={(format) => buildGuestsFile(query.data, format)}
          onClose={() => setExporting(false)}
        />
      )}
      {dialog && (
        <GuestDialogs
          dialog={dialog}
          households={query.data ?? []}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  );
}

interface CardProps {
  household: Household;
  canEdit: boolean;
  onOpen: (dialog: GuestDialog) => void;
}

const contactsOf = ({ contactPhone, contactEmail }: Household) =>
  [contactPhone, contactEmail].filter(Boolean).join(' · ');

// пометки текстом, а не только цветом
const GuestMarks = ({ guest }: { guest: Guest }) => (
  <>
    {guest.isChild && <span className="text-muted-foreground"> · ребёнок</span>}
    {guest.plusOneAllowed && <span className="text-muted-foreground"> · можно +1</span>}
  </>
);

// Один гость: без слов о семье, хотя хранится как семья из одного (ADR-03 гостей)
function SoloCard({ household, canEdit, onOpen }: CardProps) {
  const [guest] = household.guests;
  if (!guest) return null;
  const name = guestName(guest);
  const contacts = contactsOf(household);

  return (
    <Card>
      <CardHeader>
        <div className="break-words">
          <h3 className="inline text-xl font-semibold">{name}</h3>
          <GuestMarks guest={guest} />
        </div>
        {contacts && <p className="break-all text-muted-foreground">{contacts}</p>}
        {soloNotes(household) && (
          <p className="break-words whitespace-pre-line text-muted-foreground">
            {soloNotes(household)}
          </p>
        )}
      </CardHeader>
      {canEdit && (
        <CardContent className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            aria-label={`Изменить: ${name}`}
            onClick={() => onOpen({ kind: 'edit-solo', household, guest })}
          >
            Изменить
          </Button>
          <Button
            size="sm"
            variant="destructive"
            aria-label={`Удалить: ${name}`}
            onClick={() => onOpen({ kind: 'delete-solo', household, guest })}
          >
            Удалить
          </Button>
          <Button
            size="sm"
            variant="outline"
            aria-label={`Добавить человека: ${name}`}
            onClick={() => onOpen({ kind: 'add-member', household })}
          >
            Добавить человека
          </Button>
        </CardContent>
      )}
    </Card>
  );
}

function HouseholdCard({ household, canEdit, onOpen }: CardProps) {
  const contacts = contactsOf(household);

  return (
    <Card>
      <CardHeader>
        <h3 className="text-xl font-semibold break-words">{household.name}</h3>
        {contacts && <p className="break-all text-muted-foreground">{contacts}</p>}
        {household.notes && <p className="break-words text-muted-foreground">{household.notes}</p>}
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {household.guests.length === 0 ? (
          <p>В семье нет гостей</p>
        ) : (
          <Table aria-label={`Гости: ${household.name}`}>
            <TableBody>
              {household.guests.map((guest) => (
                <TableRow key={guest.id}>
                  <TableCell className="break-words whitespace-normal">
                    {guestName(guest)}
                    <GuestMarks guest={guest} />
                    {guest.notes && (
                      <span className="block text-muted-foreground">{guest.notes}</span>
                    )}
                  </TableCell>
                  {canEdit && (
                    <TableCell className="w-px">
                      <div className="flex flex-col gap-1 sm:flex-row">
                        <Button
                          size="sm"
                          variant="outline"
                          aria-label={`Изменить: ${guestName(guest)}`}
                          onClick={() => onOpen({ kind: 'edit-guest', household, guest })}
                        >
                          Изменить
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          aria-label={`Удалить: ${guestName(guest)}`}
                          onClick={() => onOpen({ kind: 'delete-guest', household, guest })}
                        >
                          Удалить
                        </Button>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              aria-label={`Добавить в семью: ${household.name}`}
              onClick={() => onOpen({ kind: 'add-member', household })}
            >
              Добавить в семью
            </Button>
            <Button
              size="sm"
              variant="outline"
              aria-label={`Изменить семью: ${household.name}`}
              onClick={() => onOpen({ kind: 'edit-household', household })}
            >
              Изменить семью
            </Button>
            <Button
              size="sm"
              variant="destructive"
              aria-label={`Удалить семью: ${household.name}`}
              onClick={() => onOpen({ kind: 'delete-household', household })}
            >
              Удалить семью
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
