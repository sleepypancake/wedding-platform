import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addMemberMutation,
  createMemberLinkMutation,
  listMembersOptions,
  removeMemberMutation,
  updateMemberMutation,
} from '@wedding/api-client/react-query';
import { addMemberRequestSchema, type AccountLink, type WeddingMember } from '@wedding/contracts';
import { useState } from 'react';
import { apiClient } from '@/api';
import { ConfirmDialog, FormDialog } from '@/components/dialogs';
import { SelectField, TextField } from '@/components/fields';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { QueryState } from '@/components/query-state';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { errorMessage } from '@/lib/error-message';
import { ROLE_NAMES, WEDDING_ROLE_ITEMS } from '@/lib/labels';
import { formValues, useValidation } from '@/lib/use-validation';
import { LinkDialog } from '@/pages/wedding/link-dialog';
import { useWedding } from '@/pages/wedding/wedding-context';
import { sessionQuery } from '@/session';

type Dialog =
  | { kind: 'add' }
  | { kind: 'role' | 'link' | 'remove'; member: WeddingMember }
  // токен живёт только здесь, пока окно открыто
  | { kind: 'show-link'; email: string; link: AccountLink };

const passwordState = (member: WeddingMember) =>
  member.hasPassword ? 'Пароль задан' : 'Пароль не задан';

export function MembersPage() {
  const { can } = useWedding();

  // запрос без права вернул бы 403, поэтому не делаем его вовсе
  return can('members.manage') ? <Members /> : <p role="alert">Нет доступа</p>;
}

function Members() {
  const { wedding, can } = useWedding();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [notice, setNotice] = useState('');
  const query = useQuery(
    listMembersOptions({ client: apiClient, path: { weddingId: wedding.id } }),
  );
  const canInvite = can('members.invite');
  // пара может убрать только организатора
  const canRemove = (member: WeddingMember) => canInvite || member.role === 'PLANNER';
  const open = (next: Dialog) => {
    setNotice('');
    setDialog(next);
  };
  const close = () => setDialog(null);

  return (
    <section aria-labelledby="members-title" className="flex flex-col gap-4">
      <PageHeader
        as="h2"
        id="members-title"
        title="Участники"
        actions={
          canInvite && <Button onClick={() => open({ kind: 'add' })}>Добавить участника</Button>
        }
      />
      {notice && <p role="status">{notice}</p>}
      <QueryState query={query}>
        {(members) =>
          members.length === 0 ? (
            <EmptyState title="Участников пока нет" />
          ) : (
            <div className="overflow-hidden rounded-xl bg-card shadow-card ring-1 ring-border/50">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Email</TableHead>
                    <TableHead className="hidden sm:table-cell">Роль</TableHead>
                    <TableHead className="text-right">Действия</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {members.map((member) => (
                    <TableRow key={member.id}>
                      <TableCell className="break-all whitespace-normal">
                        {member.email}
                        <span className="block text-muted-foreground">
                          <span className="sm:hidden">{ROLE_NAMES[member.role]} · </span>
                          {passwordState(member)}
                        </span>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        {ROLE_NAMES[member.role]}
                      </TableCell>
                      <TableCell>
                        {/* между кнопками столбиком — 12 px: зоны нажатия по 44 px не наезжают */}
                        <div className="flex flex-col items-end gap-3 sm:flex-row sm:justify-end sm:gap-2">
                          {canInvite && (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                aria-label={`Сменить роль: ${member.email}`}
                                onClick={() => open({ kind: 'role', member })}
                              >
                                Роль
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                aria-label={`Ссылка для пароля: ${member.email}`}
                                onClick={() => open({ kind: 'link', member })}
                              >
                                Ссылка
                              </Button>
                            </>
                          )}
                          {canRemove(member) && (
                            <Button
                              size="sm"
                              variant="destructive"
                              aria-label={`Удалить: ${member.email}`}
                              onClick={() => open({ kind: 'remove', member })}
                            >
                              Удалить
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )
        }
      </QueryState>

      {dialog?.kind === 'add' && (
        <AddDialog
          onClose={close}
          onAdded={({ member, link }) => {
            if (link) return setDialog({ kind: 'show-link', email: member.email, link });
            close();
            setNotice(
              `${member.email} добавлен. Ссылка не нужна: вход по прежнему паролю этой почты`,
            );
          }}
        />
      )}
      {dialog?.kind === 'role' && <RoleDialog member={dialog.member} onClose={close} />}
      {dialog?.kind === 'link' && (
        <NewLinkDialog
          member={dialog.member}
          onClose={close}
          onCreated={(link) => setDialog({ kind: 'show-link', email: dialog.member.email, link })}
        />
      )}
      {dialog?.kind === 'remove' && <RemoveDialog member={dialog.member} onClose={close} />}
      {dialog?.kind === 'show-link' && (
        <LinkDialog email={dialog.email} link={dialog.link} onClose={close} />
      )}
    </section>
  );
}

// и после неудачи тоже: список мог измениться без нас
function useRefresh() {
  const { wedding } = useWedding();
  const queryClient = useQueryClient();
  const { queryKey } = listMembersOptions({ client: apiClient, path: { weddingId: wedding.id } });

  return async () => {
    // свои роль и участие тоже могли измениться
    await Promise.all([
      queryClient.invalidateQueries({ queryKey }),
      queryClient.invalidateQueries({ queryKey: sessionQuery.queryKey }),
    ]);
  };
}

function AddDialog({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: (result: { member: WeddingMember; link: AccountLink | null }) => void;
}) {
  const { wedding } = useWedding();
  const refresh = useRefresh();
  const validation = useValidation({ email: 'Укажите email', role: 'Выберите роль' });
  const add = useMutation({
    ...addMemberMutation({ client: apiClient }),
    gcTime: 0,
    onSettled: refresh,
  });

  return (
    <FormDialog
      title="Новый участник"
      description="Тому, у кого ещё нет пароля, будет выдана одноразовая ссылка"
      submitLabel="Добавить"
      pending={add.isPending}
      error={
        add.isError ? errorMessage(add.error, { 409: 'Этот человек уже участвует в свадьбе' }) : ''
      }
      onClose={onClose}
      onSubmit={(form) => {
        const body = validation.validate(form, addMemberRequestSchema, formValues(form));
        // обработчик у вызова: после отмены окна он не сработает и не тронет другое
        if (body) add.mutate({ path: { weddingId: wedding.id }, body }, { onSuccess: onAdded });
      }}
    >
      <TextField
        type="email"
        name="email"
        label="Email"
        required
        autoComplete="off"
        error={validation.error('email')}
      />
      <SelectField name="role" label="Роль" items={WEDDING_ROLE_ITEMS} defaultValue="COUPLE" />
    </FormDialog>
  );
}

function RoleDialog({ member, onClose }: { member: WeddingMember; onClose: () => void }) {
  const { wedding } = useWedding();
  const refresh = useRefresh();
  const update = useMutation({
    ...updateMemberMutation({ client: apiClient }),
    onSettled: refresh,
  });

  return (
    <FormDialog
      title="Роль участника"
      description={member.email}
      submitLabel="Сохранить"
      pending={update.isPending}
      error={update.isError ? errorMessage(update.error) : ''}
      onClose={onClose}
      onSubmit={(form) =>
        update.mutate(
          {
            path: { weddingId: wedding.id, memberId: member.id },
            body: { role: formValues(form).role as WeddingMember['role'] },
          },
          { onSuccess: onClose },
        )
      }
    >
      <SelectField name="role" label="Роль" items={WEDDING_ROLE_ITEMS} defaultValue={member.role} />
    </FormDialog>
  );
}

function NewLinkDialog({
  member,
  onClose,
  onCreated,
}: {
  member: WeddingMember;
  onClose: () => void;
  onCreated: (link: AccountLink) => void;
}) {
  const { wedding } = useWedding();
  const refresh = useRefresh();
  const create = useMutation({
    ...createMemberLinkMutation({ client: apiClient }),
    gcTime: 0,
    onSettled: refresh,
  });

  return (
    <ConfirmDialog
      title="Выдать новую ссылку?"
      description={`${member.email}: прежняя ссылка перестанет действовать, а открытые входы завершатся.${
        member.hasPassword ? ' Старый пароль действует, пока по ссылке не задан новый.' : ''
      }`}
      confirmLabel="Выдать ссылку"
      pending={create.isPending}
      error={
        create.isError
          ? errorMessage(create.error, { 409: 'Администратору платформы ссылки не выдаются' })
          : ''
      }
      onClose={onClose}
      onConfirm={() =>
        create.mutate(
          { path: { weddingId: wedding.id, memberId: member.id } },
          { onSuccess: onCreated },
        )
      }
    />
  );
}

function RemoveDialog({ member, onClose }: { member: WeddingMember; onClose: () => void }) {
  const { wedding } = useWedding();
  const refresh = useRefresh();
  const remove = useMutation({
    ...removeMemberMutation({ client: apiClient }),
    onSettled: refresh,
  });

  return (
    <ConfirmDialog
      title="Удалить участника?"
      description={`${member.email} потеряет доступ к этой свадьбе.`}
      confirmLabel="Удалить"
      destructive
      pending={remove.isPending}
      error={
        remove.isError
          ? errorMessage(remove.error, { 409: 'Участник уже изменён. Проверьте список' })
          : ''
      }
      onClose={onClose}
      onConfirm={() =>
        remove.mutate(
          { path: { weddingId: wedding.id, memberId: member.id } },
          { onSuccess: onClose },
        )
      }
    />
  );
}
