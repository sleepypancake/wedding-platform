import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getWebsiteOptions, saveWebsiteSectionMutation } from '@wedding/api-client/react-query';
import type {
  PublishIssue,
  SectionDraft,
  SectionSchema,
  SiteSchema,
  Website,
  WebsiteSection,
} from '@wedding/contracts';
import { ChevronDown } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'react-router';
import { ApiError, apiClient } from '@/api';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/error-message';
import {
  draftErrors,
  editorLocales,
  errorLocales,
  isSameDraft,
  localeName,
  sectionDraftOf,
  sectionSummary,
} from '@/lib/site-content';
import { useWedding } from '@/pages/wedding/wedding-context';
import type { FieldEnv } from './field-controls';
import { PublishBar } from './publish';
import { SectionFields, type ChangeDraft } from './section-form';

// Компьютер (≥ 1024 px): список разделов слева и форма справа; телефон — раскрывающиеся
// карточки разделов (ADR-05)
const WIDE = '(min-width: 64rem)';
const subscribeWide = (notify: () => void) => {
  if (typeof window.matchMedia !== 'function') return () => undefined;
  const query = window.matchMedia(WIDE);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
};
const isWide = () => typeof window.matchMedia === 'function' && window.matchMedia(WIDE).matches;
const useWide = () => useSyncExternalStore(subscribeWide, isWide, () => false);

type Edit = { draft: SectionDraft; version: number };

type SaveState =
  { kind: 'idle' } | { kind: 'saved' } | { kind: 'conflict' } | { kind: 'error'; message: string };

const LEAVE_QUESTION = 'Есть несохранённые изменения. Уйти без сохранения?';

// Уход с несохранённым — предупреждение: закрытие вкладки и переход по ссылке внутри админки
function useLeaveGuard(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const beforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    const click = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.('a[href]');
      if (!link || link.getAttribute('target') === '_blank' || event.defaultPrevented) return;
      if (!window.confirm(LEAVE_QUESTION)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', click, true);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('click', click, true);
    };
  }, [active]);
}

export function SiteEditor({ website, schema }: { website: Website; schema: SiteSchema }) {
  const { wedding, can } = useWedding();
  const weddingId = wedding.id;
  const queryClient = useQueryClient();
  const queryKey = getWebsiteOptions({ client: apiClient, path: { weddingId } }).queryKey;
  const wide = useWide();

  const locales = editorLocales(website, schema);
  const mainLocale = locales[0] ?? schema.locales[0] ?? 'ru';
  const [locale, setLocale] = useState(mainLocale);
  const activeLocale = locales.includes(locale) ? locale : mainLocale;

  const [params, setParams] = useSearchParams();
  const requested = params.get('section');
  const current =
    schema.sections.find((section) => section.key === requested) ?? schema.sections[0]!;
  // на телефоне раздел можно и свернуть
  const [collapsed, setCollapsed] = useState(false);

  // правки по разделам поверх сохранённого; нет правки — показывается сохранённое. Версия —
  // та, на которой правку начали: обновление данных с сервера её не меняет, поэтому чужое
  // сохранение того же раздела даёт 409, а не перезапись
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [saveStates, setSaveStates] = useState<Record<string, SaveState>>({});
  const [showErrors, setShowErrors] = useState<Record<string, boolean>>({});

  const serverSection = (key: string): WebsiteSection | undefined =>
    website.sections.find((section) => section.key === key);
  const draftOf = (key: string) => edits[key]?.draft ?? sectionDraftOf(serverSection(key));
  const isDirty = (key: string) =>
    edits[key] !== undefined && !isSameDraft(edits[key].draft, sectionDraftOf(serverSection(key)));
  const dirtyKeys = schema.sections.map(({ key }) => key).filter(isDirty);
  useLeaveGuard(dirtyKeys.length > 0);

  const change =
    (key: string): ChangeDraft =>
    (update) => {
      setEdits((all) => {
        const current = all[key];
        const server = serverSection(key);
        return {
          ...all,
          [key]: {
            draft: update(current?.draft ?? sectionDraftOf(server)),
            version: current?.version ?? server?.version ?? 0,
          },
        };
      });
      setSaveStates((all) => ({ ...all, [key]: { kind: 'idle' } }));
    };

  const save = useMutation(saveWebsiteSectionMutation({ client: apiClient }));

  const saveSection = (section: SectionSchema) => {
    const draft = draftOf(section.key);
    const errors = draftErrors(section, draft, schema.locales);
    if (Object.keys(errors).length > 0) {
      setShowErrors((all) => ({ ...all, [section.key]: true }));
      setSaveStates((all) => ({
        ...all,
        [section.key]: { kind: 'error', message: 'Исправьте отмеченные поля' },
      }));
      return;
    }
    save.mutate(
      {
        path: { weddingId, sectionKey: section.key },
        body: {
          version: edits[section.key]?.version ?? serverSection(section.key)?.version ?? 0,
          content: draft.content,
          translations: draft.translations as Record<string, Record<string, unknown>>,
        },
      },
      {
        onSuccess: (saved) => {
          queryClient.setQueryData(queryKey, (old: Website | undefined) =>
            old
              ? {
                  ...old,
                  sections: old.sections.some(({ key }) => key === saved.key)
                    ? old.sections.map((item) => (item.key === saved.key ? saved : item))
                    : [...old.sections, saved],
                }
              : old,
          );
          // «есть неопубликованные изменения» считает API
          void queryClient.invalidateQueries({ queryKey });
          // если за время сохранения правок не было — черновик совпал с сохранённым;
          // иначе новые правки продолжаются от сохранённой версии
          setEdits((all) => {
            const current = all[section.key];
            if (!current) return all;
            const next = { ...all };
            if (isSameDraft(current.draft, draft)) delete next[section.key];
            else next[section.key] = { ...current, version: saved.version };
            return next;
          });
          setShowErrors((all) => ({ ...all, [section.key]: false }));
          setSaveStates((all) => ({ ...all, [section.key]: { kind: 'saved' } }));
        },
        onError: (error) =>
          setSaveStates((all) => ({
            ...all,
            [section.key]:
              error instanceof ApiError && error.status === 409
                ? { kind: 'conflict' }
                : {
                    kind: 'error',
                    message: errorMessage(error, {
                      400: 'API не принял раздел: проверьте поля',
                      404: 'Сайт не найден. Обновите страницу',
                    }),
                  },
          })),
      },
    );
  };

  const reloadSection = async (key: string) => {
    await queryClient.refetchQueries({ queryKey });
    setEdits((all) => {
      const next = { ...all };
      delete next[key];
      return next;
    });
    setSaveStates((all) => ({ ...all, [key]: { kind: 'idle' } }));
  };

  const select = (key: string) => {
    setCollapsed(false);
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.set('section', key);
        return next;
      },
      { replace: true },
    );
  };

  const goTo = (issue: PublishIssue) => {
    select(issue.section);
    if (issue.locale && locales.includes(issue.locale)) setLocale(issue.locale);
    // поле получает фокус после отрисовки формы
    window.setTimeout(() => {
      const form = document.getElementById(`site-section-${issue.section}`);
      form?.scrollIntoView?.({ block: 'start' });
      form?.querySelector<HTMLElement>('[aria-invalid="true"], input, textarea, button')?.focus();
    }, 0);
  };

  const env: FieldEnv = {
    weddingId,
    frontendKey: website.frontendKey,
    locale: activeLocale,
    mainLocale,
    multilingual: locales.length > 1,
  };

  const form = (section: SectionSchema) => {
    const draft = draftOf(section.key);
    const errors = showErrors[section.key] ? draftErrors(section, draft, schema.locales) : {};
    const otherErrors = errorLocales(errors).filter((lang) => lang !== activeLocale);
    const state = saveStates[section.key] ?? { kind: 'idle' };
    const dirty = isDirty(section.key);
    return (
      <form
        id={`site-section-${section.key}`}
        aria-labelledby={`site-section-${section.key}-title`}
        noValidate
        className="flex scroll-mt-24 flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          saveSection(section);
        }}
      >
        <div className="flex flex-col gap-1">
          <h3 id={`site-section-${section.key}-title`} className="text-2xl font-semibold">
            {section.label}
          </h3>
          {section.hint && <p className="text-sm text-muted-foreground">{section.hint}</p>}
        </div>
        <SectionFields
          section={section}
          draft={draft}
          errors={errors}
          env={env}
          draggable={wide}
          onChange={change(section.key)}
        />
        {otherErrors.length > 0 && (
          <p role="alert" className="text-sm text-destructive">
            Есть ошибки на других языках:{' '}
            {otherErrors.map((lang, index) => (
              <span key={lang}>
                {index > 0 && ', '}
                <button
                  type="button"
                  className="underline underline-offset-4"
                  onClick={() => setLocale(lang)}
                >
                  {localeName(lang)}
                </button>
              </span>
            ))}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={save.isPending || !dirty}>
            {save.isPending && save.variables?.path.sectionKey === section.key
              ? 'Сохраняем…'
              : 'Сохранить раздел'}
          </Button>
          <p role="status" className="text-sm text-muted-foreground">
            {state.kind === 'saved' && !dirty
              ? 'Сохранено'
              : dirty
                ? 'Есть несохранённые изменения'
                : ''}
          </p>
        </div>
        {state.kind === 'error' && (
          <p role="alert" className="text-sm text-destructive">
            {state.message}
          </p>
        )}
        {state.kind === 'conflict' && (
          <div
            role="alert"
            className="flex flex-col items-start gap-2 rounded-lg bg-destructive/10 p-3 text-sm"
          >
            <p className="text-destructive">
              Раздел только что изменил другой участник. Ваши правки не сохранены.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void reloadSection(section.key)}
            >
              Загрузить свежую версию
            </Button>
          </div>
        )}
      </form>
    );
  };

  const sectionLabel = (section: SectionSchema) => (
    <span className="flex min-w-0 flex-col">
      <span className="flex items-center gap-2 font-medium">
        {section.label}
        {isDirty(section.key) && (
          <span aria-label="не сохранено" className="size-2 rounded-full bg-ornament" />
        )}
      </span>
      <span className="text-xs text-muted-foreground">
        {sectionSummary(section, draftOf(section.key))}
      </span>
    </span>
  );

  return (
    <div className="flex flex-col gap-5">
      <PublishBar
        weddingId={weddingId}
        website={website}
        schema={schema}
        canPublish={can('site.publish')}
        dirtyLabels={schema.sections.filter(({ key }) => isDirty(key)).map(({ label }) => label)}
        onGoTo={goTo}
      />
      {locales.length > 1 && (
        <div role="group" aria-label="Язык текстов" className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">Язык текстов:</span>
          {locales.map((lang, index) => (
            <Button
              key={lang}
              type="button"
              size="sm"
              variant={lang === activeLocale ? 'default' : 'outline'}
              aria-pressed={lang === activeLocale}
              onClick={() => setLocale(lang)}
            >
              {localeName(lang)}
              {index === 0 ? ' (основной)' : ''}
            </Button>
          ))}
        </div>
      )}
      {wide ? (
        <div className="grid grid-cols-[14rem_minmax(0,1fr)] items-start gap-8">
          <nav aria-label="Разделы сайта" className="sticky top-28 flex flex-col gap-1">
            {schema.sections.map((section) => (
              <button
                key={section.key}
                type="button"
                aria-current={section.key === current.key ? 'true' : undefined}
                onClick={() => select(section.key)}
                className="rounded-lg px-3 py-2 text-left outline-none hover:bg-secondary/60 focus-visible:ring-3 focus-visible:ring-ring aria-[current=true]:bg-secondary aria-[current=true]:text-primary"
              >
                {sectionLabel(section)}
              </button>
            ))}
          </nav>
          <div className="rounded-xl bg-card p-6 shadow-card ring-1 ring-border/50">
            {form(current)}
          </div>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {schema.sections.map((section) => {
            const open = section.key === current.key && !collapsed;
            return (
              <li
                key={section.key}
                className="rounded-xl bg-card shadow-card ring-1 ring-border/50"
              >
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={`site-section-${section.key}`}
                  onClick={() => (open ? setCollapsed(true) : select(section.key))}
                  className="flex min-h-14 w-full items-center gap-3 rounded-xl px-4 py-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring"
                >
                  <span className="min-w-0 flex-1">{sectionLabel(section)}</span>
                  <ChevronDown
                    aria-hidden="true"
                    className={`size-5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
                  />
                </button>
                {open && <div className="border-t border-border/60 px-4 py-5">{form(section)}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
