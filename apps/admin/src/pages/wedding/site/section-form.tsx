import {
  isLocalized,
  isRepeat,
  type LeafField,
  type RepeatField,
  type SectionDraft,
  type SectionSchema,
} from '@wedding/contracts';
import { ChevronDown, GripVertical } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/dialogs';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import {
  addItem,
  emptyItem,
  errorKey,
  fieldValue,
  itemPath,
  itemsOf,
  itemSummary,
  itemValue,
  lacksTranslation,
  moveItem,
  removeItem,
  setFieldValue,
  setItemValue,
  type Item,
} from '@/lib/site-content';
import { LeafControl, type FieldEnv } from './field-controls';

export type ChangeDraft = (change: (draft: SectionDraft) => SectionDraft) => void;

interface FormProps {
  section: SectionSchema;
  draft: SectionDraft;
  errors: Record<string, string>;
  env: FieldEnv;
  // перетаскивание блоков — дополнительно, на компьютере
  draggable: boolean;
  onChange: ChangeDraft;
}

// Поля раздела по схеме: тексты — на выбранном языке, остальное — общее (ADR-05)
export function SectionFields({ section, draft, errors, env, draggable, onChange }: FormProps) {
  return (
    <div className="flex flex-col gap-5">
      {section.fields.map((field) =>
        isRepeat(field) ? (
          <RepeatEditor
            key={field.key}
            repeat={field}
            draft={draft}
            errors={errors}
            env={env}
            draggable={draggable}
            onChange={onChange}
          />
        ) : (
          <LeafControl
            key={field.key}
            field={field}
            env={env}
            value={fieldValue(draft, field, env.locale)}
            mainValue={isLocalized(field) ? fieldValue(draft, field, env.mainLocale) : undefined}
            error={errors[errorKey(isLocalized(field) ? env.locale : null, field.key)]}
            onChange={(update) =>
              onChange((current) =>
                setFieldValue(
                  current,
                  field,
                  env.locale,
                  update(fieldValue(current, field, env.locale)),
                ),
              )
            }
          />
        ),
      )}
    </div>
  );
}

function RepeatEditor({
  repeat,
  draft,
  errors,
  env,
  draggable,
  onChange,
}: Omit<FormProps, 'section'> & { repeat: RepeatField }) {
  const items = itemsOf(draft, repeat);
  // раскрытые блоки; новый блок раскрывается сразу
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const [removing, setRemoving] = useState<Item | null>(null);
  const [dragged, setDragged] = useState<number | null>(null);
  const full = items.length >= repeat.max;
  const atMin = items.length <= repeat.min;

  const toggle = (id: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 flex w-full items-baseline justify-between gap-3">
        <span className="font-heading text-xl font-semibold">{repeat.label}</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {items.length} из {repeat.max}
        </span>
      </legend>
      {items.length > 0 && (
        <ol className="flex flex-col gap-3">
          {items.map((item, index) => {
            const summary = itemSummary(draft, repeat, item, index, env.locale, env.mainLocale);
            const expanded = open.has(item.id);
            const missing = lacksTranslation(draft, repeat, item, env.locale, env.mainLocale);
            const hasError = repeat.fields.some(
              (field) =>
                errors[
                  errorKey(isLocalized(field) ? env.locale : null, itemPath(repeat, item.id, field))
                ],
            );
            return (
              <li
                key={item.id}
                draggable={draggable}
                onDragStart={(event) => {
                  setDragged(index);
                  event.dataTransfer.effectAllowed = 'move';
                }}
                onDragOver={(event) => {
                  if (dragged !== null) event.preventDefault();
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  if (dragged !== null)
                    onChange((current) => moveItem(current, repeat, dragged, index));
                  setDragged(null);
                }}
                onDragEnd={() => setDragged(null)}
                className={`rounded-xl bg-card shadow-card ring-1 ${hasError ? 'ring-destructive' : 'ring-border/60'} ${dragged === index ? 'opacity-60' : ''}`}
              >
                <div className="flex flex-wrap items-center gap-2 px-3 py-2 sm:px-4">
                  {draggable && (
                    <GripVertical
                      aria-hidden="true"
                      className="size-4 shrink-0 cursor-grab text-muted-foreground"
                    />
                  )}
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => toggle(item.id)}
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring"
                  >
                    <ChevronDown
                      aria-hidden="true"
                      className={`size-4 shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`}
                    />
                    <span className="min-w-0 flex-1 font-medium break-words">{summary}</span>
                  </button>
                  {missing && <StatusBadge tone="muted">нет перевода</StatusBadge>}
                  {hasError && <StatusBadge tone="danger">ошибка</StatusBadge>}
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={index === 0}
                      aria-label={`Выше: ${summary}`}
                      onClick={() =>
                        onChange((current) => moveItem(current, repeat, index, index - 1))
                      }
                    >
                      Выше
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={index === items.length - 1}
                      aria-label={`Ниже: ${summary}`}
                      onClick={() =>
                        onChange((current) => moveItem(current, repeat, index, index + 1))
                      }
                    >
                      Ниже
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={atMin}
                      aria-label={`Удалить: ${summary}`}
                      onClick={() => setRemoving(item)}
                    >
                      Удалить
                    </Button>
                  </div>
                </div>
                {expanded && (
                  <div className="flex flex-col gap-4 border-t border-border/60 px-3 py-4 sm:px-4">
                    {repeat.fields.map((field: LeafField) => (
                      <LeafControl
                        key={field.key}
                        field={field}
                        env={env}
                        value={itemValue(draft, repeat, item, field, env.locale)}
                        mainValue={
                          isLocalized(field)
                            ? itemValue(draft, repeat, item, field, env.mainLocale)
                            : undefined
                        }
                        error={
                          errors[
                            errorKey(
                              isLocalized(field) ? env.locale : null,
                              itemPath(repeat, item.id, field),
                            )
                          ]
                        }
                        onChange={(update) =>
                          onChange((current) => {
                            const fresh = itemsOf(current, repeat).find(({ id }) => id === item.id);
                            if (!fresh) return current;
                            const previous = itemValue(current, repeat, fresh, field, env.locale);
                            return setItemValue(
                              current,
                              repeat,
                              item.id,
                              field,
                              env.locale,
                              update(previous),
                            );
                          })
                        }
                      />
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <div className="flex flex-col items-start gap-1">
        <Button
          type="button"
          variant="outline"
          disabled={full}
          aria-describedby={full ? `${repeat.key}-limit` : undefined}
          onClick={() => {
            const item = emptyItem(repeat);
            onChange((current) => addItem(current, repeat, item));
            setOpen((current) => new Set(current).add(item.id));
          }}
        >
          + {repeat.addLabel}
        </Button>
        {full && (
          <p id={`${repeat.key}-limit`} className="text-xs text-muted-foreground">
            Не больше {repeat.max}
          </p>
        )}
      </div>
      {removing && (
        <ConfirmDialog
          title={`Удалить ${repeat.itemLabel}?`}
          description={`«${itemSummary(
            draft,
            repeat,
            removing,
            items.findIndex(({ id }) => id === removing.id),
            env.locale,
            env.mainLocale,
          )}» пропадёт на всех языках. Изменение вступит в силу после сохранения раздела.`}
          pending={false}
          confirmLabel="Удалить"
          destructive
          onClose={() => setRemoving(null)}
          onConfirm={() => {
            onChange((current) => removeItem(current, repeat, removing.id));
            setRemoving(null);
          }}
        />
      )}
    </fieldset>
  );
}
