import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getWebsiteOptions,
  getWeddingOptions,
  updateWeddingLanguagesMutation,
} from '@wedding/api-client/react-query';
import {
  siteSchemaOf,
  updateWeddingLanguagesRequestSchema,
  type Wedding,
} from '@wedding/contracts';
import { useState, type FormEvent } from 'react';
import { apiClient } from '@/api';
import { ConfirmDialog } from '@/components/dialogs';
import { CheckboxField, NativeSelectField, TextField } from '@/components/fields';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { errorMessage } from '@/lib/error-message';
import { languageName, parseLanguages } from '@/lib/languages';
import { formValues, useValidation } from '@/lib/use-validation';
import { sessionQuery } from '@/session';

export const TURN_OFF_WARNING =
  'Семьи с этим языком получат ссылку на основном языке; тексты на нём сохранятся.';

// Языки сайта (ADR-04 плана site-domains): пара, организатор и администратор. Если сайт есть —
// только языки его дизайна; без сайта — коды из полного списка, как раньше.
export function SiteLanguages({ wedding }: { wedding: Wedding }) {
  const schema = wedding.siteFrontendKey ? siteSchemaOf(wedding.siteFrontendKey) : null;
  // запрос живёт здесь: форма пересоздаётся по сохранённым языкам, а «Сохранено» остаётся
  const save = useSave(wedding);
  return (
    <Card role="region" aria-labelledby="site-languages-title">
      <CardHeader className="gap-1">
        <h3 id="site-languages-title" className="font-heading text-xl font-semibold">
          Языки сайта
        </h3>
        <p className="text-muted-foreground">
          На этих языках открывается сайт и составляется анкета. Основной язык гость видит без
          выбора.
        </p>
      </CardHeader>
      <CardContent>
        {schema ? (
          <DesignLanguages
            key={wedding.languages.join(',')}
            wedding={wedding}
            available={schema.locales}
            save={save}
          />
        ) : (
          <FreeLanguages key={wedding.languages.join(',')} wedding={wedding} save={save} />
        )}
      </CardContent>
    </Card>
  );
}

function useSave(wedding: Wedding) {
  const queryClient = useQueryClient();
  const path = { weddingId: wedding.id };
  return useMutation({
    ...updateWeddingLanguagesMutation({ client: apiClient }),
    onSuccess: async (data) => {
      queryClient.setQueryData(getWeddingOptions({ client: apiClient, path }).queryKey, data);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: sessionQuery.queryKey }),
        queryClient.invalidateQueries({
          queryKey: getWebsiteOptions({ client: apiClient, path }).queryKey,
        }),
      ]);
    },
  });
}

type Save = ReturnType<typeof useSave>;

const ERRORS = { 400: 'Такого языка нет у дизайна сайта или список пуст' };

function DesignLanguages({
  wedding,
  available,
  save,
}: {
  wedding: Wedding;
  available: readonly string[];
  save: Save;
}) {
  const [checked, setChecked] = useState(
    () => new Set(wedding.languages.filter((code) => available.includes(code))),
  );
  const firstChecked = available.find((code) => checked.has(code));
  const [main, setMain] = useState(() =>
    wedding.languages[0] && available.includes(wedding.languages[0])
      ? wedding.languages[0]
      : firstChecked,
  );
  const [confirming, setConfirming] = useState<string[] | null>(null);
  const [empty, setEmpty] = useState(false);

  const currentMain = main && checked.has(main) ? main : firstChecked;
  const next = currentMain
    ? [currentMain, ...available.filter((code) => checked.has(code) && code !== currentMain)]
    : [];
  const send = () => save.mutate({ path: { weddingId: wedding.id }, body: { languages: next } });

  const toggle = (code: string, on: boolean) => {
    save.reset();
    setEmpty(false);
    setChecked((current) => {
      const copy = new Set(current);
      if (on) copy.add(code);
      else copy.delete(code);
      return copy;
    });
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (next.length === 0) return setEmpty(true);
    const removed = wedding.languages.filter((code) => !next.includes(code));
    if (removed.length > 0) setConfirming(removed);
    else send();
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold">Языки дизайна сайта</legend>
        {available.map((code) => (
          <CheckboxField
            key={code}
            name="languages"
            value={code}
            label={languageName(code)}
            checked={checked.has(code)}
            onChange={(event) => toggle(code, event.target.checked)}
          />
        ))}
      </fieldset>
      {next.length > 1 && (
        <NativeSelectField
          label="Основной язык"
          value={currentMain}
          onChange={(event) => setMain(event.target.value)}
        >
          {next.map((code) => (
            <option key={code} value={code}>
              {languageName(code)}
            </option>
          ))}
        </NativeSelectField>
      )}
      {empty && (
        <p role="alert" className="text-destructive">
          Выберите хотя бы один язык
        </p>
      )}
      {save.isError && !confirming && (
        <p role="alert" className="text-destructive">
          {errorMessage(save.error, ERRORS)}
        </p>
      )}
      {save.isSuccess && <p role="status">Сохранено</p>}
      <Button type="submit" className="self-start" disabled={save.isPending}>
        {save.isPending ? 'Сохраняем…' : 'Сохранить языки'}
      </Button>
      {confirming && (
        <ConfirmDialog
          title={`Выключить ${confirming.map(languageName).join(', ')}?`}
          description={TURN_OFF_WARNING}
          confirmLabel="Выключить"
          pending={save.isPending}
          error={save.isError ? errorMessage(save.error, ERRORS) : undefined}
          onClose={() => setConfirming(null)}
          onConfirm={() =>
            save.mutate(
              { path: { weddingId: wedding.id }, body: { languages: next } },
              { onSuccess: () => setConfirming(null) },
            )
          }
        />
      )}
    </form>
  );
}

// Сайта на платформе нет (демо-сайт): коды языков текстом, как раньше в управлении
function FreeLanguages({ wedding, save }: { wedding: Wedding; save: Save }) {
  const validation = useValidation({
    languages: 'Коды языков через запятую, например ru, en: до 10 без повторов',
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = validation.validate(event.currentTarget, updateWeddingLanguagesRequestSchema, {
      languages: parseLanguages(formValues(event.currentTarget).languages ?? ''),
    });
    if (body) save.mutate({ path: { weddingId: wedding.id }, body });
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <TextField
        name="languages"
        label="Коды языков"
        autoCapitalize="none"
        spellCheck={false}
        defaultValue={wedding.languages.join(', ')}
        hint="Через запятую, первый — основной: ru, en. Список должен совпадать с тем, что умеет сайт"
        error={validation.error('languages')}
      />
      {save.isError && (
        <p role="alert" className="text-destructive">
          {errorMessage(save.error, ERRORS)}
        </p>
      )}
      {save.isSuccess && <p role="status">Сохранено</p>}
      <Button type="submit" className="self-start" disabled={save.isPending}>
        {save.isPending ? 'Сохраняем…' : 'Сохранить языки'}
      </Button>
    </form>
  );
}
