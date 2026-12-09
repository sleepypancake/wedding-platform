import { useMutation, useQueryClient } from '@tanstack/react-query';
import { applyGuestImport, previewGuestImport } from '@wedding/api-client';
import { listHouseholdsOptions } from '@wedding/api-client/react-query';
import {
  IMPORT_COLUMNS_LIMIT,
  IMPORT_FIELDS,
  IMPORT_FILE_MAX_BYTES,
  IMPORT_ROWS_LIMIT,
  type GuestImportReport,
  type ImportIssue,
  type ImportRow,
} from '@wedding/contracts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { apiClient } from '@/api';
import { NativeSelectField, TextField } from '@/components/fields';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { errorMessage } from '@/lib/error-message';
import {
  FIELD_LABELS,
  duplicateFields,
  guessMapping,
  missingFields,
  toImportRows,
  type Mapping,
} from '@/lib/guest-import/columns';
import { TableReadError, readTable, type Table } from '@/lib/guest-import/read-table';
import { familiesWord, guestsWord, rowsWord, skippedRows } from '@/lib/guest-import/report';
import { downloadTemplate } from '@/lib/guest-import/template';
import { useWedding } from '@/pages/wedding/wedding-context';

const request = { client: apiClient, throwOnError: true } as const;

const STEPS = ['Файл', 'Колонки', 'Проверка', 'Готово'] as const;

type State =
  | { step: 'file' }
  | { step: 'columns'; table: Table; mapping: Mapping }
  | {
      step: 'check';
      table: Table;
      mapping: Mapping;
      rows: ImportRow[];
      report: GuestImportReport;
      // применение нашло не то, что показывал предпросмотр
      changed: boolean;
    }
  | { step: 'done'; report: GuestImportReport };

const STEP_INDEX = { file: 0, columns: 1, check: 2, done: 3 } as const;

const IMPORT_ERRORS = {
  400: 'Таблица не прошла проверку. Вернитесь к колонкам и проверьте их',
  413: 'Таблица слишком большая для отправки. Уберите лишние колонки или длинные заметки',
};

export function ImportDialog({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<State>({ step: 'file' });
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  const stepIndex = STEP_INDEX[state.step];

  // при смене шага фокус на заголовок шага: экранный диктор читает, куда человек попал
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    // диалог сам возвращает фокус на окно, когда убранный с экрана элемент (кнопка шага)
    // теряет фокус, — поэтому ставим фокус на заголовок после него, а не сразу
    let inner = 0;
    const outer = window.requestAnimationFrame(() => {
      inner = window.requestAnimationFrame(() => heading.current?.focus());
    });
    return () => {
      window.cancelAnimationFrame(outer);
      window.cancelAnimationFrame(inner);
    };
  }, [state.step]);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Импорт гостей</DialogTitle>
          <DialogDescription>
            Шаг {stepIndex + 1} из {STEPS.length}: {STEPS[stepIndex]}
          </DialogDescription>
        </DialogHeader>
        <h3 ref={heading} tabIndex={-1} className="text-base font-medium outline-none">
          {
            {
              file: 'Выберите файл со списком гостей',
              columns: 'Что в каких колонках',
              check: 'Проверьте, что добавится',
              done: 'Гости добавлены',
            }[state.step]
          }
        </h3>
        {state.step === 'file' && (
          <FileStep
            onClose={onClose}
            onRead={(table) =>
              setState({ step: 'columns', table, mapping: guessMapping(table.headers) })
            }
          />
        )}
        {state.step === 'columns' && (
          <ColumnsStep
            table={state.table}
            mapping={state.mapping}
            onMapping={(mapping) => setState({ ...state, mapping })}
            onBack={() => setState({ step: 'file' })}
            onChecked={(rows, report) =>
              setState({
                step: 'check',
                table: state.table,
                mapping: state.mapping,
                rows,
                report,
                changed: false,
              })
            }
          />
        )}
        {state.step === 'check' && (
          <CheckStep
            rows={state.rows}
            report={state.report}
            changed={state.changed}
            onBack={() => setState({ step: 'columns', table: state.table, mapping: state.mapping })}
            onResult={(applied, report) =>
              setState(applied ? { step: 'done', report } : { ...state, report, changed: true })
            }
          />
        )}
        {state.step === 'done' && <DoneStep report={state.report} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function Footer({ children }: { children: ReactNode }) {
  return <DialogFooter>{children}</DialogFooter>;
}

function FileStep({ onRead, onClose }: { onRead: (table: Table) => void; onClose: () => void }) {
  const [error, setError] = useState<string>();
  const [reading, setReading] = useState(false);
  const [template, setTemplate] = useState<'xlsx' | 'csv' | null>(null);

  async function load(file: File | undefined) {
    if (!file) return;
    setError(undefined);
    setReading(true);
    try {
      onRead(await readTable(file));
    } catch (failure) {
      setError(
        failure instanceof TableReadError
          ? failure.message
          : 'Не получилось прочитать файл. Проверьте, что это XLSX или CSV',
      );
    } finally {
      setReading(false);
    }
  }

  async function download(format: 'xlsx' | 'csv') {
    setTemplate(format);
    try {
      await downloadTemplate(format);
    } catch {
      setError('Не получилось собрать шаблон. Попробуйте ещё раз');
    } finally {
      setTemplate(null);
    }
  }

  return (
    <>
      <div className="flex flex-col gap-4">
        <p>
          Загрузите список из Excel или CSV. Ничего не добавится, пока вы не подтвердите. Уже
          внесённые гости не меняются: файл только добавляет новых.
        </p>
        <div className="flex flex-col gap-2">
          <p className="font-medium">Шаблон с примерами</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={template !== null}
              onClick={() => void download('xlsx')}
            >
              Скачать шаблон XLSX
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={template !== null}
              onClick={() => void download('csv')}
            >
              Скачать шаблон CSV
            </Button>
          </div>
        </div>
        <TextField
          type="file"
          label="Файл со списком гостей"
          accept=".xlsx,.csv,.txt,.tsv"
          disabled={reading}
          hint={`XLSX или CSV, до ${IMPORT_FILE_MAX_BYTES / 1024 / 1024} МиБ, до ${IMPORT_ROWS_LIMIT} строк и ${IMPORT_COLUMNS_LIMIT} колонок. Читается первый лист`}
          onChange={(event) => {
            void load(event.target.files?.[0]);
            // тот же файл можно выбрать ещё раз после исправления
            event.target.value = '';
          }}
        />
        {reading && <p role="status">Читаем файл…</p>}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </div>
      <Footer>
        <Button type="button" variant="outline" onClick={onClose}>
          Отмена
        </Button>
      </Footer>
    </>
  );
}

function ColumnsStep({
  table,
  mapping,
  onMapping,
  onBack,
  onChecked,
}: {
  table: Table;
  mapping: Mapping;
  onMapping: (mapping: Mapping) => void;
  onBack: () => void;
  onChecked: (rows: ImportRow[], report: GuestImportReport) => void;
}) {
  const { wedding } = useWedding();
  const [problem, setProblem] = useState<string>();
  const preview = useMutation({
    mutationFn: async (rows: ImportRow[]) =>
      (await previewGuestImport({ ...request, path: { weddingId: wedding.id }, body: { rows } }))
        .data,
  });

  const ignored = table.headers.filter((_, index) => !mapping[index]);

  function submit() {
    const missing = missingFields(mapping);
    const doubled = duplicateFields(mapping);
    if (missing.length > 0) {
      setProblem(
        `Выберите колонку для поля «${missing.map((field) => FIELD_LABELS[field]).join('», «')}»`,
      );
      return;
    }
    if (doubled.length > 0) {
      setProblem(
        `Поле «${doubled.map((field) => FIELD_LABELS[field]).join('», «')}» выбрано в нескольких колонках`,
      );
      return;
    }
    setProblem(undefined);

    const rows = toImportRows(table, mapping);
    if (rows.length === 0) {
      setProblem('В выбранных колонках нет данных');
      return;
    }
    // mutateAsync, а не колбэк в mutate: колбэк пропадает, если окно перерисовалось до ответа;
    // ошибка показывается через preview.error
    preview.mutateAsync(rows).then(
      (checked) => onChecked(rows, checked),
      () => undefined,
    );
  }

  return (
    <>
      <div className="flex flex-col gap-4">
        <p>
          Мы подобрали поля по названиям колонок. Поправьте, если ошиблись. Колонки, которые не
          нужны, оставьте «Не загружать».
        </p>
        <ul className="flex flex-col gap-3">
          {table.headers.map((header, index) => {
            const sample = table.rows.find(({ cells }) => cells[index]?.trim())?.cells[index];
            return (
              <li key={index}>
                <NativeSelectField
                  label={`Колонка ${index + 1}: ${header ? `«${header}»` : 'без названия'}`}
                  hint={sample ? `Например: ${sample.slice(0, 60)}` : 'В колонке нет данных'}
                  value={mapping[index] ?? ''}
                  onChange={(event) => {
                    const next = [...mapping];
                    next[index] =
                      IMPORT_FIELDS.find((field) => field === event.target.value) ?? null;
                    onMapping(next);
                  }}
                >
                  <option value="">Не загружать</option>
                  {IMPORT_FIELDS.map((field) => (
                    <option key={field} value={field}>
                      {FIELD_LABELS[field]}
                    </option>
                  ))}
                </NativeSelectField>
              </li>
            );
          })}
        </ul>
        {ignored.length > 0 && (
          <p role="status" className="text-muted-foreground">
            Не будут загружены колонки:{' '}
            {ignored.map((header) => header || 'без названия').join(', ')}
          </p>
        )}
        {problem && (
          <p role="alert" className="text-destructive">
            {problem}
          </p>
        )}
        {preview.error && (
          <p role="alert" className="text-destructive">
            {errorMessage(preview.error, IMPORT_ERRORS)}
          </p>
        )}
      </div>
      <Footer>
        <Button type="button" variant="outline" onClick={onBack}>
          Назад
        </Button>
        <Button type="button" disabled={preview.isPending} onClick={submit}>
          {preview.isPending ? 'Проверяем…' : 'Проверить'}
        </Button>
      </Footer>
    </>
  );
}

function CheckStep({
  rows,
  report,
  changed,
  onBack,
  onResult,
}: {
  rows: ImportRow[];
  report: GuestImportReport;
  changed: boolean;
  onBack: () => void;
  onResult: (applied: boolean, report: GuestImportReport) => void;
}) {
  const { wedding } = useWedding();
  const queryClient = useQueryClient();
  const apply = useMutation({
    mutationFn: async () =>
      (
        await applyGuestImport({
          ...request,
          path: { weddingId: wedding.id },
          body: {
            rows,
            expected: { households: report.newHouseholds, guests: report.newGuests },
          },
        })
      ).data,
    // и после неудачи: часть могла записаться, пока ответ не дошёл
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: listHouseholdsOptions({ client: apiClient, path: { weddingId: wedding.id } })
          .queryKey,
      }),
  });
  const skipped = skippedRows(report);
  const blocked = report.limitMessage !== null || report.newGuests === 0;

  return (
    <>
      <div className="flex flex-col gap-4">
        {changed && (
          <p role="status" className="rounded-lg border p-3">
            С момента проверки список гостей изменился. Ниже то, что добавится сейчас. Проверьте и
            подтвердите ещё раз.
          </p>
        )}
        <dl aria-label="Итог проверки" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(
            [
              ['Новых семей', report.newHouseholds],
              ['Новых гостей', report.newGuests],
              ['Повторов', report.duplicates.length],
              ['Строк с ошибками', new Set(report.errors.map(({ row }) => row)).size],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="rounded-lg border p-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="text-2xl font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
        {report.guestsInExistingHouseholds > 0 && (
          <p>Из новых гостей {report.guestsInExistingHouseholds} добавим в уже внесённые семьи.</p>
        )}
        <p className="text-muted-foreground">
          Повторы и строки с ошибками будут пропущены. Добавление нельзя отменить: ненужных гостей
          придётся удалять вручную.
        </p>
        {report.limitMessage && (
          <p role="alert" className="text-destructive">
            {report.limitMessage}. Ничего не будет добавлено: уберите лишние строки
          </p>
        )}
        {report.newGuests === 0 && !report.limitMessage && (
          <p role="status">Добавлять нечего: все строки — повторы или с ошибками.</p>
        )}
        <IssueList
          title="Строки с ошибками"
          note="Эти строки не добавятся. Исправьте их в файле и загрузите файл ещё раз: повторы пропустятся"
          issues={report.errors}
          open
        />
        <IssueList title="Повторы" note="Эти гости уже есть" issues={report.duplicates} />
        <IssueList title="Предупреждения" issues={report.warnings} />
        {apply.error && (
          <p role="alert" className="text-destructive">
            {errorMessage(apply.error, IMPORT_ERRORS)}
          </p>
        )}
      </div>
      <Footer>
        <Button type="button" variant="outline" onClick={onBack} disabled={apply.isPending}>
          Назад
        </Button>
        <Button
          type="button"
          disabled={blocked || apply.isPending}
          onClick={() =>
            void apply.mutateAsync().then(
              ({ applied, report: next }) => onResult(applied, next),
              () => undefined, // ошибка показывается через apply.error
            )
          }
        >
          {apply.isPending
            ? 'Добавляем…'
            : `Добавить ${report.newGuests}${skipped > 0 ? `, пропустить ${skipped}` : ''}`}
        </Button>
      </Footer>
    </>
  );
}

function IssueList({
  title,
  note,
  issues,
  open = false,
}: {
  title: string;
  note?: string;
  issues: ImportIssue[];
  open?: boolean;
}) {
  if (issues.length === 0) return null;

  return (
    <details open={open} className="rounded-lg border p-3">
      <summary className="cursor-pointer font-medium">
        {title}: {issues.length}
      </summary>
      {note && <p className="mt-2 text-muted-foreground">{note}</p>}
      <div
        role="region"
        aria-label={title}
        tabIndex={0}
        className="mt-2 max-h-56 overflow-auto rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <table className="w-full text-left">
          <thead>
            <tr>
              <th scope="col" className="w-20 pr-3 pb-1 font-medium">
                Строка
              </th>
              <th scope="col" className="pb-1 font-medium">
                Что не так
              </th>
            </tr>
          </thead>
          <tbody>
            {issues.map((issue, index) => (
              <tr key={index} className="align-top">
                <td className="pr-3 pb-1">{issue.row}</td>
                <td className="pb-1 break-words">{issue.message}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function DoneStep({ report, onClose }: { report: GuestImportReport; onClose: () => void }) {
  const skipped = skippedRows(report);

  return (
    <>
      <div className="flex flex-col gap-2" role="status">
        <p className="text-lg font-medium">
          Добавлено {report.newGuests} {guestsWord(report.newGuests)}
          {report.newHouseholds > 0 &&
            ` в ${report.newHouseholds} новых ${familiesWord(report.newHouseholds)}`}
          {report.guestsInExistingHouseholds > 0 &&
            `, ещё ${report.guestsInExistingHouseholds} — в уже внесённые семьи`}
          .
        </p>
        {skipped > 0 && (
          <p className="text-muted-foreground">
            Пропущено: {skipped} {rowsWord(skipped)} (повторы и строки с ошибками).
          </p>
        )}
        {report.guestsInExistingHouseholds > 0 && (
          <p className="text-muted-foreground">
            Если у этих семей уже есть приглашения, они помечены «состав изменился»: подтвердите их
            на вкладке «Приглашения».
          </p>
        )}
      </div>
      <Footer>
        <Button type="button" onClick={onClose}>
          Готово
        </Button>
      </Footer>
    </>
  );
}
