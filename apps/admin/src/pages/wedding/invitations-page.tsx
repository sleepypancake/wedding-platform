import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getInvitationLink, listInvitationLinks } from '@wedding/api-client';
import {
  createInvitationsMutation,
  getWeddingOptions,
  listHouseholdsOptions,
  listInvitationsOptions,
  markInvitationSentMutation,
  restoreInvitationMutation,
  revokeInvitationMutation,
  rotateInvitationMutation,
  updateHouseholdMutation,
  updateInvitationMutation,
} from '@wedding/api-client/react-query';
import type { Household, Invitation } from '@wedding/contracts';
import { useState } from 'react';
import { apiClient } from '@/api';
import { ConfirmDialog } from '@/components/dialogs';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { QueryState } from '@/components/query-state';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { errorMessage } from '@/lib/error-message';
import { formatDateTime } from '@/lib/event-date';
import { householdTitle } from '@/lib/guest-list';
import { languageName } from '@/lib/languages';
import { INVITATION_STATUS_NAMES, copyToClipboard, invitationOf } from '@/lib/invitations';
import { INVITATION_STATUS_TONES } from '@/lib/status-tones';
import { FamilyLanguageField } from '@/pages/wedding/family-language';
import { useWedding } from '@/pages/wedding/wedding-context';

export function InvitationsPage() {
  const { can } = useWedding();

  return can('invitations.manage') ? <Invitations /> : <p role="alert">Нет доступа</p>;
}

const request = { client: apiClient, throwOnError: true } as const;

// Что показать после действия над ссылкой
type Notice =
  | { kind: 'done'; text: string }
  // буфер обмена недоступен: текст показывается, чтобы скопировать вручную
  | { kind: 'manual'; text: string; label: string }
  | { kind: 'error'; text: string };

const LINK_ERRORS = {
  409: 'Ссылку собрать нельзя: не задан адрес сайта или приглашение отозвано',
};

function Invitations() {
  const { wedding, can } = useWedding();
  const weddingId = wedding.id;
  const settings = useQuery(getWeddingOptions({ client: apiClient, path: { weddingId } }));
  const households = useQuery(listHouseholdsOptions({ client: apiClient, path: { weddingId } }));
  const invitations = useQuery(listInvitationsOptions({ client: apiClient, path: { weddingId } }));
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [confirm, setConfirm] = useState<{
    kind: 'rotate' | 'revoke';
    household: Household;
    invitation: Invitation;
  } | null>(null);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: listInvitationsOptions({ client: apiClient, path: { weddingId } }).queryKey,
      }),
      queryClient.invalidateQueries({
        queryKey: listHouseholdsOptions({ client: apiClient, path: { weddingId } }).queryKey,
      }),
    ]);
  const options = {
    // и после неудачи: приглашение мог изменить кто-то другой
    onSettled: refresh,
    onMutate: () => setNotice(null),
    onError: (error: unknown) =>
      setNotice({ kind: 'error', text: errorMessage(error, LINK_ERRORS) }),
  };

  const create = useMutation({ ...createInvitationsMutation({ client: apiClient }), ...options });
  const markSent = useMutation({
    ...markInvitationSentMutation({ client: apiClient }),
    ...options,
    onSuccess: () => setNotice({ kind: 'done', text: 'Отмечено как отправленное' }),
  });
  const restore = useMutation({ ...restoreInvitationMutation({ client: apiClient }), ...options });
  const confirmed = {
    ...options,
    onSuccess: () => setConfirm(null),
  };
  const rotate = useMutation({ ...rotateInvitationMutation({ client: apiClient }), ...confirmed });
  const revoke = useMutation({ ...revokeInvitationMutation({ client: apiClient }), ...confirmed });
  const confirmRoster = useMutation({
    ...updateInvitationMutation({ client: apiClient }),
    ...options,
  });
  const setLocale = useMutation({ ...updateHouseholdMutation({ client: apiClient }), ...options });
  const busy =
    create.isPending ||
    markSent.isPending ||
    restore.isPending ||
    rotate.isPending ||
    revoke.isPending ||
    confirmRoster.isPending ||
    setLocale.isPending;

  const copy = async (text: string, label: string, done: string) =>
    setNotice(
      (await copyToClipboard(text))
        ? { kind: 'done', text: done }
        : { kind: 'manual', text, label },
    );

  const copyLink = async (household: Household, invitation: Invitation) => {
    setNotice(null);
    try {
      // ссылка запрашивается каждый раз: язык семьи мог измениться
      const { data } = await getInvitationLink({
        ...request,
        path: { weddingId, invitationId: invitation.id },
      });
      await copy(
        data.url,
        `Ссылка: ${householdTitle(household)}`,
        `Ссылка скопирована: ${householdTitle(household)}`,
      );
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error, LINK_ERRORS) });
    }
  };

  const copyAll = async (all: Household[]) => {
    setNotice(null);
    try {
      const { data } = await listInvitationLinks({ ...request, path: { weddingId } });
      const urls = new Map(data.map((item) => [item.householdId, item.url]));
      const lines = all
        .filter(({ id }) => urls.has(id))
        .map((household) => `${householdTitle(household)} — ${urls.get(household.id)}`);
      await copy(lines.join('\n'), 'Ссылки всех семей', `Скопировано ссылок: ${lines.length}`);
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error, LINK_ERRORS) });
    }
  };

  return (
    <section aria-labelledby="invitations-title" className="flex flex-col gap-4">
      <PageHeader as="h2" id="invitations-title" title="Приглашения" />
      <QueryState query={settings}>
        {(site) => (
          <QueryState query={households}>
            {(allHouseholds) => (
              <QueryState query={invitations}>
                {(allInvitations) => {
                  // без гостей приглашать некого
                  const invitable = allHouseholds.filter(({ guests }) => guests.length > 0);
                  const rows = invitable.map((household) => ({
                    household,
                    invitation: invitationOf(household, allInvitations),
                  }));
                  const withoutInvitation = rows.filter(
                    ({ invitation }) => !invitation || invitation.status === 'REVOKED',
                  );
                  const withLinks = rows.filter(
                    ({ invitation }) => invitation && invitation.status !== 'REVOKED',
                  );
                  const noSite = site.siteUrl === null;

                  if (allHouseholds.length === 0) {
                    return <EmptyState title="Сначала добавьте гостей на вкладке «Гости»" />;
                  }

                  return (
                    <>
                      {noSite && (
                        <p role="status" className="rounded-lg border border-border bg-card p-3">
                          Адрес сайта свадьбы не задан, поэтому ссылки собрать нельзя. Его указывает
                          администратор платформы в настройках свадьбы.
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {withoutInvitation.some(({ invitation }) => !invitation) && (
                          <Button
                            disabled={busy}
                            onClick={() => create.mutate({ path: { weddingId }, body: {} })}
                          >
                            Создать приглашения для всех семей
                          </Button>
                        )}
                        {withLinks.length > 0 && (
                          <Button
                            variant="outline"
                            disabled={busy || noSite}
                            onClick={() => void copyAll(invitable)}
                          >
                            Скопировать все ссылки
                          </Button>
                        )}
                      </div>
                      <NoticeView notice={notice} />
                      <ul className="flex flex-col gap-4">
                        {rows.map(({ household, invitation }) => (
                          <li key={household.id}>
                            <FamilyCard
                              household={household}
                              invitation={invitation}
                              languages={site.languages}
                              canEdit={can('guests.edit')}
                              noSite={noSite}
                              busy={busy}
                              onCreate={() =>
                                create.mutate({
                                  path: { weddingId },
                                  body: { householdId: household.id },
                                })
                              }
                              onCopy={(item) => void copyLink(household, item)}
                              onMarkSent={(item) =>
                                markSent.mutate({ path: { weddingId, invitationId: item.id } })
                              }
                              onRestore={(item) =>
                                restore.mutate({ path: { weddingId, invitationId: item.id } })
                              }
                              onAsk={(kind, item) =>
                                setConfirm({ kind, household, invitation: item })
                              }
                              onConfirmRoster={(item) =>
                                confirmRoster.mutate({
                                  path: { weddingId, invitationId: item.id },
                                  body: { guestIds: household.guests.map(({ id }) => id) },
                                })
                              }
                              onLocale={(locale) =>
                                setLocale.mutate({
                                  path: { weddingId, householdId: household.id },
                                  body: { locale: locale || null },
                                })
                              }
                            />
                          </li>
                        ))}
                      </ul>
                    </>
                  );
                }}
              </QueryState>
            )}
          </QueryState>
        )}
      </QueryState>
      {confirm?.kind === 'rotate' && (
        <ConfirmDialog
          title="Сделать новую ссылку?"
          description={`Прежняя ссылка семьи «${householdTitle(confirm.household)}» перестанет работать. Ответ семьи сохранится, но отметки «отправлено» и «открыли» сбросятся.`}
          confirmLabel="Новая ссылка"
          pending={rotate.isPending}
          error={rotate.isError ? errorMessage(rotate.error, LINK_ERRORS) : ''}
          onClose={() => setConfirm(null)}
          onConfirm={() =>
            rotate.mutate({ path: { weddingId, invitationId: confirm.invitation.id } })
          }
        />
      )}
      {confirm?.kind === 'revoke' && (
        <ConfirmDialog
          title="Отозвать приглашение?"
          description={`Ссылка семьи «${householdTitle(confirm.household)}» перестанет открываться. Ответ семьи сохранится, приглашение можно восстановить.`}
          confirmLabel="Отозвать"
          destructive
          pending={revoke.isPending}
          error={revoke.isError ? errorMessage(revoke.error, LINK_ERRORS) : ''}
          onClose={() => setConfirm(null)}
          onConfirm={() =>
            revoke.mutate({ path: { weddingId, invitationId: confirm.invitation.id } })
          }
        />
      )}
    </section>
  );
}

function NoticeView({ notice }: { notice: Notice | null }) {
  if (!notice) return <p role="status" className="sr-only" />;
  if (notice.kind === 'error') {
    return (
      <p role="alert" className="text-destructive">
        {notice.text}
      </p>
    );
  }
  if (notice.kind === 'done') return <p role="status">{notice.text}</p>;

  return (
    <div className="flex flex-col gap-2">
      <p role="alert">Не удалось скопировать автоматически. Выделите текст и скопируйте вручную.</p>
      <textarea
        readOnly
        aria-label={notice.label}
        rows={Math.min(notice.text.split('\n').length, 8)}
        value={notice.text}
        onFocus={(event) => event.currentTarget.select()}
        className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1 text-base break-all md:text-sm"
      />
    </div>
  );
}

function FamilyCard({
  household,
  invitation,
  languages,
  canEdit,
  noSite,
  busy,
  onCreate,
  onCopy,
  onMarkSent,
  onRestore,
  onAsk,
  onConfirmRoster,
  onLocale,
}: {
  household: Household;
  invitation: Invitation | null;
  languages: string[];
  canEdit: boolean;
  noSite: boolean;
  busy: boolean;
  onCreate: () => void;
  onCopy: (invitation: Invitation) => void;
  onMarkSent: (invitation: Invitation) => void;
  onRestore: (invitation: Invitation) => void;
  onAsk: (kind: 'rotate' | 'revoke', invitation: Invitation) => void;
  onConfirmRoster: (invitation: Invitation) => void;
  onLocale: (locale: string) => void;
}) {
  const title = householdTitle(household);
  const revoked = invitation?.status === 'REVOKED';
  const when = invitation
    ? (invitation.respondedAt ?? invitation.openedAt ?? invitation.sentAt)
    : null;

  return (
    <Card>
      <CardHeader>
        <h3 className="text-xl font-semibold break-words">{title}</h3>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
          <StatusBadge tone={invitation ? INVITATION_STATUS_TONES[invitation.status] : 'muted'}>
            {invitation ? INVITATION_STATUS_NAMES[invitation.status] : 'Приглашения нет'}
          </StatusBadge>
          <span>
            Гостей: {household.guests.length}
            {when && !revoked ? ` · ${formatDateTime(when)}` : ''}
          </span>
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {invitation?.membersChanged && !revoked && (
          <div
            role="status"
            className="flex flex-col items-start gap-2 rounded-lg border border-ornament/60 bg-secondary/50 p-3"
          >
            <p>
              После приглашения в семье изменился состав гостей. Проверьте, кого вы приглашаете, и
              подтвердите состав — отметка пропадёт. Новые гости уже могут ответить.
            </p>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              aria-label={`Подтвердить состав: ${title}`}
              onClick={() => onConfirmRoster(invitation)}
            >
              Подтвердить состав
            </Button>
          </div>
        )}
        {languages.length > 1 &&
          (canEdit ? (
            <FamilyLanguageField
              languages={languages}
              value={household.locale ?? ''}
              onChange={(event) => onLocale(event.target.value)}
              ariaLabel={`Язык приглашения: ${title}`}
              hint={undefined}
              disabled={busy}
            />
          ) : (
            <p>
              Язык приглашения:{' '}
              {household.locale ? languageName(household.locale) : 'как у свадьбы'}
            </p>
          ))}
        <div className="flex flex-wrap gap-2">
          {!invitation && (
            <Button
              size="sm"
              disabled={busy}
              aria-label={`Создать приглашение: ${title}`}
              onClick={onCreate}
            >
              Создать приглашение
            </Button>
          )}
          {invitation && !revoked && (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={busy || noSite}
                aria-label={`Скопировать ссылку: ${title}`}
                onClick={() => onCopy(invitation)}
              >
                Скопировать ссылку
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                aria-label={`Отметить отправленным: ${title}`}
                onClick={() => onMarkSent(invitation)}
              >
                Отправлено
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                aria-label={`Новая ссылка: ${title}`}
                onClick={() => onAsk('rotate', invitation)}
              >
                Новая ссылка
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={busy}
                aria-label={`Отозвать: ${title}`}
                onClick={() => onAsk('revoke', invitation)}
              >
                Отозвать
              </Button>
            </>
          )}
          {invitation && revoked && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              aria-label={`Восстановить: ${title}`}
              onClick={() => onRestore(invitation)}
            >
              Восстановить
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
