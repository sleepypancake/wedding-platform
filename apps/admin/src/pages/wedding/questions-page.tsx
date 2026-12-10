import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createQuestionMutation,
  deleteQuestionMutation,
  getWeddingOptions,
  listQuestionsOptions,
  reorderQuestionsMutation,
  updateQuestionMutation,
} from '@wedding/api-client/react-query';
import {
  OPTION_LABEL_MAX_LENGTH,
  OPTIONS_PER_QUESTION_LIMIT,
  QUESTION_LABEL_MAX_LENGTH,
  createQuestionRequestSchema,
  isChoiceType,
  questionScopeSchema,
  questionTypeSchema,
  type Question,
  type QuestionOptionInput,
  type QuestionScope,
  type QuestionType,
} from '@wedding/contracts';
import { useState } from 'react';
import { apiClient } from '@/api';
import { ConfirmDialog, FormDialog } from '@/components/dialogs';
import { CheckboxField, NativeSelectField, TextField } from '@/components/fields';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { QueryState } from '@/components/query-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { errorMessage } from '@/lib/error-message';
import { languageName } from '@/lib/languages';
import { QUESTION_SCOPE_NAMES, QUESTION_TYPE_NAMES, textOf } from '@/lib/responses';
import { formValues } from '@/lib/use-validation';
import { useWedding } from '@/pages/wedding/wedding-context';

export function QuestionsPage() {
  const { can } = useWedding();

  return can('settings.edit') ? <Questions /> : <p role="alert">Нет доступа</p>;
}

type Dialog = { kind: 'create' } | { kind: 'edit' | 'delete'; question: Question };

const ERRORS = {
  400: 'Проверьте тексты: нужен основной язык и не меньше двух вариантов у вопроса с выбором',
  409: 'Не получилось: достигнут предел вопросов, на вопрос уже есть ответы или вариант уже выбрали гости',
};

function Questions() {
  const { wedding } = useWedding();
  const weddingId = wedding.id;
  const settings = useQuery(getWeddingOptions({ client: apiClient, path: { weddingId } }));
  const questions = useQuery(listQuestionsOptions({ client: apiClient, path: { weddingId } }));
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const options = {
    // и после неудачи: вопрос мог изменить кто-то другой
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: listQuestionsOptions({ client: apiClient, path: { weddingId } }).queryKey,
      }),
  };
  const create = useMutation({ ...createQuestionMutation({ client: apiClient }), ...options });
  const update = useMutation({ ...updateQuestionMutation({ client: apiClient }), ...options });
  const remove = useMutation({ ...deleteQuestionMutation({ client: apiClient }), ...options });
  const reorder = useMutation({ ...reorderQuestionsMutation({ client: apiClient }), ...options });
  const busy = update.isPending || reorder.isPending || remove.isPending;
  const failed = update.error ?? reorder.error;

  const close = () => {
    setDialog(null);
    create.reset();
    update.reset();
    remove.reset();
  };

  return (
    <section aria-labelledby="questions-title" className="flex flex-col gap-4">
      <PageHeader
        as="h2"
        id="questions-title"
        title="Анкета"
        description="Вопросы, которые гости увидят в приглашении вместе с «придёт / не придёт»."
        actions={
          questions.data && (
            <Button onClick={() => setDialog({ kind: 'create' })}>Добавить вопрос</Button>
          )
        }
      />
      {failed && (
        <p role="alert" className="text-destructive">
          {errorMessage(failed, ERRORS)}
        </p>
      )}
      <QueryState query={settings}>
        {({ languages }) => (
          <QueryState query={questions}>
            {(list) => {
              if (list.length === 0) return <EmptyState title="Вопросов пока нет" />;

              const move = (index: number, step: -1 | 1) => {
                const ids = list.map(({ id }) => id);
                const [moved] = ids.splice(index, 1);
                ids.splice(index + step, 0, moved!);
                update.reset();
                reorder.mutate({ path: { weddingId }, body: { questionIds: ids } });
              };

              return (
                <ol className="flex flex-col gap-4">
                  {list.map((question, index) => {
                    const title = textOf(question.label, languages);
                    return (
                      <li key={question.id}>
                        <Card>
                          <CardHeader>
                            <h3 className="text-xl font-semibold break-words">{title}</h3>
                            <p className="text-muted-foreground">
                              {QUESTION_TYPE_NAMES[question.type]} ·{' '}
                              {QUESTION_SCOPE_NAMES[question.scope]} ·{' '}
                              {question.isRequired ? 'обязательный' : 'необязательный'}
                              {question.isActive ? '' : ' · выключен: гости его не видят'}
                            </p>
                          </CardHeader>
                          <CardContent className="flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy || index === 0}
                              aria-label={`Выше: ${title}`}
                              onClick={() => move(index, -1)}
                            >
                              Выше
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy || index === list.length - 1}
                              aria-label={`Ниже: ${title}`}
                              onClick={() => move(index, 1)}
                            >
                              Ниже
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              aria-label={`Изменить: ${title}`}
                              onClick={() => setDialog({ kind: 'edit', question })}
                            >
                              Изменить
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              aria-label={`${question.isActive ? 'Выключить' : 'Включить'}: ${title}`}
                              onClick={() => {
                                reorder.reset();
                                update.mutate({
                                  path: { weddingId, questionId: question.id },
                                  body: { isActive: !question.isActive },
                                });
                              }}
                            >
                              {question.isActive ? 'Выключить' : 'Включить'}
                            </Button>
                            {question.hasAnswers ? (
                              <span className="self-center text-muted-foreground">
                                Есть ответы: удалить нельзя, только выключить
                              </span>
                            ) : (
                              <Button
                                size="sm"
                                variant="destructive"
                                aria-label={`Удалить: ${title}`}
                                onClick={() => setDialog({ kind: 'delete', question })}
                              >
                                Удалить
                              </Button>
                            )}
                          </CardContent>
                        </Card>
                      </li>
                    );
                  })}
                </ol>
              );
            }}
          </QueryState>
        )}
      </QueryState>
      {settings.data && dialog?.kind === 'create' && (
        <QuestionForm
          languages={settings.data.languages}
          pending={create.isPending}
          error={create.isError ? errorMessage(create.error, ERRORS) : ''}
          onClose={close}
          onSubmit={(body) => create.mutate({ path: { weddingId }, body }, { onSuccess: close })}
        />
      )}
      {settings.data && dialog?.kind === 'edit' && (
        <QuestionForm
          question={dialog.question}
          languages={settings.data.languages}
          pending={update.isPending}
          error={update.isError ? errorMessage(update.error, ERRORS) : ''}
          onClose={close}
          onSubmit={({ label, isRequired, options }) =>
            update.mutate(
              {
                path: { weddingId, questionId: dialog.question.id },
                body: { label, isRequired, ...(options ? { options } : {}) },
              },
              { onSuccess: close },
            )
          }
        />
      )}
      {settings.data && dialog?.kind === 'delete' && (
        <ConfirmDialog
          title="Удалить вопрос?"
          description={`Вопрос «${textOf(dialog.question.label, settings.data.languages)}» будет удалён насовсем.`}
          confirmLabel="Удалить"
          destructive
          pending={remove.isPending}
          error={
            remove.isError
              ? errorMessage(remove.error, {
                  409: 'На вопрос уже есть ответы: его можно только выключить',
                })
              : ''
          }
          onClose={close}
          onConfirm={() =>
            remove.mutate(
              { path: { weddingId, questionId: dialog.question.id } },
              { onSuccess: close },
            )
          }
        />
      )}
    </section>
  );
}

const TYPE_ITEMS = questionTypeSchema.options;
const SCOPE_ITEMS = questionScopeSchema.options;

interface Row {
  key: number;
  // у существующего варианта: по нему хранятся ответы гостей
  value?: string;
}

function QuestionForm({
  question,
  languages,
  pending,
  error,
  onClose,
  onSubmit,
}: {
  question?: Question;
  languages: string[];
  pending: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (body: {
    type: QuestionType;
    scope: QuestionScope;
    label: Record<string, string>;
    isRequired: boolean;
    options?: QuestionOptionInput[];
  }) => void;
}) {
  const [main = 'ru'] = languages;
  const [type, setType] = useState<QuestionType>(question?.type ?? 'TEXT');
  const [rows, setRows] = useState<Row[]>(
    () => question?.options.map(({ value }, key) => ({ key, value })) ?? [],
  );
  const [nextKey, setNextKey] = useState(rows.length);
  const [invalid, setInvalid] = useState<string | null>(null);
  const choice = isChoiceType(type);

  const texts = (values: Record<string, string>, prefix: string) =>
    Object.fromEntries(
      languages
        .map((code) => [code, (values[`${prefix}-${code}`] ?? '').trim()] as const)
        .filter(([, text]) => text),
    );

  const submit = (form: HTMLFormElement) => {
    const values = formValues(form);
    const label = texts(values, 'label');
    const options = rows.map(({ key, value }) => ({
      ...(value ? { value } : {}),
      label: texts(values, `option-${key}`),
    }));

    // первое неверное поле: к нему переходит фокус
    const problem = !label[main]
      ? { name: `label-${main}`, text: `Нужен текст на основном языке: ${languageName(main)}` }
      : choice && rows.length < 2
        ? { name: 'add-option', text: 'Добавьте не меньше двух вариантов ответа' }
        : choice && options.some((option) => !option.label[main])
          ? {
              name: `option-${rows.find((_, index) => !options[index]?.label[main])?.key}-${main}`,
              text: `У каждого варианта нужен текст на основном языке: ${languageName(main)}`,
            }
          : null;
    if (problem) {
      setInvalid(problem.text);
      form.querySelector<HTMLElement>(`[name="${problem.name}"]`)?.focus();
      return;
    }

    const body = {
      type,
      scope: (values.scope ?? question?.scope ?? 'HOUSEHOLD') as QuestionScope,
      label,
      isRequired: new FormData(form).has('isRequired'),
      ...(choice ? { options } : {}),
    };
    // тексты длиннее предела отсекает та же проверка, что и в API
    if (!createQuestionRequestSchema.safeParse(body).success) {
      setInvalid(
        `Тексты слишком длинные: вопрос до ${QUESTION_LABEL_MAX_LENGTH}, вариант до ${OPTION_LABEL_MAX_LENGTH} символов`,
      );
      return;
    }
    setInvalid(null);
    onSubmit(body);
  };

  return (
    <FormDialog
      title={question ? 'Изменить вопрос' : 'Новый вопрос'}
      submitLabel={question ? 'Сохранить' : 'Добавить'}
      pending={pending}
      error={invalid ?? error}
      onClose={onClose}
      onSubmit={submit}
    >
      {question ? (
        <p className="text-muted-foreground">
          {QUESTION_TYPE_NAMES[question.type]} · {QUESTION_SCOPE_NAMES[question.scope]}. Тип и
          область после создания не меняются: ответы потеряли бы смысл.
        </p>
      ) : (
        <>
          <NativeSelectField
            name="type"
            label="Тип ответа"
            value={type}
            onChange={(event) => setType(event.target.value as QuestionType)}
          >
            {TYPE_ITEMS.map((item) => (
              <option key={item} value={item}>
                {QUESTION_TYPE_NAMES[item]}
              </option>
            ))}
          </NativeSelectField>
          <NativeSelectField name="scope" label="Кто отвечает" defaultValue="HOUSEHOLD">
            {SCOPE_ITEMS.map((item) => (
              <option key={item} value={item}>
                {QUESTION_SCOPE_NAMES[item]}
              </option>
            ))}
          </NativeSelectField>
        </>
      )}
      {languages.map((code) => (
        <TextField
          key={code}
          name={`label-${code}`}
          label={`Вопрос, ${languageName(code)}${code === main ? ' — основной' : ''}`}
          autoComplete="off"
          defaultValue={question?.label[code] ?? ''}
        />
      ))}
      <CheckboxField
        name="isRequired"
        label="Обязательный вопрос"
        defaultChecked={question?.isRequired ?? false}
      />
      {choice && (
        <fieldset className="flex flex-col gap-3">
          <legend className="font-medium">Варианты ответа</legend>
          {rows.map(({ key }, index) => (
            <div key={key} className="flex flex-col gap-2 rounded-lg border p-3">
              {languages.map((code) => (
                <TextField
                  key={code}
                  name={`option-${key}-${code}`}
                  label={`Вариант ${index + 1}, ${languageName(code)}`}
                  autoComplete="off"
                  defaultValue={question?.options[key]?.label[code] ?? ''}
                />
              ))}
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="self-start"
                aria-label={`Убрать вариант ${index + 1}`}
                onClick={() => setRows(rows.filter((row) => row.key !== key))}
              >
                Убрать
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            name="add-option"
            className="self-start"
            disabled={rows.length >= OPTIONS_PER_QUESTION_LIMIT}
            onClick={() => {
              setRows([...rows, { key: nextKey }]);
              setNextKey(nextKey + 1);
            }}
          >
            Добавить вариант
          </Button>
        </fieldset>
      )}
    </FormDialog>
  );
}
