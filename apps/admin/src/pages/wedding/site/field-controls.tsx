import type { ChoiceField, ImagesField, LeafField } from '@wedding/contracts';
import { ImageOff } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  charCount,
  contentMediaSrc,
  illustrationSrc,
  localeName,
  SITE_UPLOAD_ERRORS,
  uploadContentMedia,
} from '@/lib/site-content';

const CONTROL_CLASS =
  'w-full rounded-lg border border-input bg-card px-3 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring aria-invalid:border-destructive md:text-sm';

export interface FieldEnv {
  weddingId: string;
  frontendKey: string;
  locale: string;
  mainLocale: string;
  // у сайта больше одного языка: общие поля подписываются «одинаково для всех языков»
  multilingual: boolean;
}

export interface LeafProps {
  field: LeafField;
  value: unknown;
  // текст того же поля на основном языке — образец при переводе
  mainValue?: unknown;
  error?: string | undefined;
  env: FieldEnv;
  // обновление от прежнего значения: загрузки фото завершаются позже правок рядом
  onChange: (update: (previous: unknown) => unknown) => void;
}

// Подпись, подсказка, «одинаково для всех языков», ошибка и счётчик — связаны с полем
function FieldFrame({
  field,
  env,
  error,
  counter,
  reference,
  children,
}: {
  field: LeafField;
  env: FieldEnv;
  error?: string | undefined;
  counter?: ReactNode;
  reference?: ReactNode;
  children: (control: {
    id: string;
    'aria-invalid': boolean;
    'aria-describedby': string | undefined;
  }) => ReactNode;
}) {
  const id = useId();
  const shared = env.multilingual && field.kind !== 'text' && field.kind !== 'multiline';
  const hints = [field.hint, shared ? 'Одинаково для всех языков' : null].filter(Boolean);
  const describedBy = [
    hints.length > 0 ? `${id}-hint` : '',
    reference ? `${id}-ref` : '',
    error ? `${id}-error` : '',
  ]
    .join(' ')
    .trim();
  const group = field.kind === 'choice' || field.kind === 'images' || field.kind === 'image';

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        {group ? (
          <span id={`${id}-label`} className="text-sm font-medium">
            {field.label}
            {field.required && <RequiredMark />}
          </span>
        ) : (
          <label htmlFor={id} className="text-sm font-medium">
            {field.label}
            {field.required && <RequiredMark />}
          </label>
        )}
        {counter}
      </div>
      {children({
        id,
        'aria-invalid': Boolean(error),
        'aria-describedby': describedBy || undefined,
      })}
      {hints.length > 0 && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hints.join('. ')}
        </p>
      )}
      {reference}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

const RequiredMark = () => (
  <span className="text-muted-foreground">
    {' '}
    <span aria-hidden="true">*</span>
    <span className="sr-only">(обязательно)</span>
  </span>
);

export function LeafControl(props: LeafProps) {
  switch (props.field.kind) {
    case 'text':
    case 'multiline':
      return <TextControl {...props} />;
    case 'time':
      return <SimpleControl {...props} type="time" />;
    case 'url':
      return <SimpleControl {...props} type="url" />;
    case 'choice':
      return <ChoiceControl {...props} field={props.field} />;
    case 'image':
      return <PhotosControl {...props} max={1} />;
    case 'images':
      return <PhotosControl {...props} max={(props.field as ImagesField).max} />;
  }
}

function TextControl({ field, value, mainValue, error, env, onChange }: LeafProps) {
  const text = typeof value === 'string' ? value : '';
  const max = field.kind === 'text' || field.kind === 'multiline' ? field.max : undefined;
  const main = typeof mainValue === 'string' ? mainValue.trim() : '';
  const translating = env.locale !== env.mainLocale;

  return (
    <FieldFrame
      field={field}
      env={env}
      error={error}
      counter={
        max ? (
          <span
            className={`text-xs tabular-nums ${charCount(text) > max ? 'text-destructive' : 'text-muted-foreground'}`}
            aria-label={`${charCount(text)} из ${max} символов`}
          >
            {charCount(text)} / {max}
          </span>
        ) : null
      }
      reference={
        translating && main ? (
          <p className="rounded-md bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">
            <span className="font-medium">{localeName(env.mainLocale)}:</span>{' '}
            <span lang={env.mainLocale} className="whitespace-pre-line">
              {main}
            </span>
          </p>
        ) : null
      }
    >
      {(control) =>
        field.kind === 'multiline' ? (
          <textarea
            {...control}
            lang={env.locale}
            rows={4}
            className={CONTROL_CLASS}
            value={text}
            onChange={(event) => {
              const next = event.target.value;
              onChange(() => next);
            }}
          />
        ) : (
          <Input
            {...control}
            lang={env.locale}
            value={text}
            onChange={(event) => {
              const next = event.target.value.replace(/[\r\n]+/g, ' ');
              onChange(() => next);
            }}
          />
        )
      }
    </FieldFrame>
  );
}

function SimpleControl({
  field,
  value,
  error,
  env,
  onChange,
  type,
}: LeafProps & { type: 'time' | 'url' }) {
  return (
    <FieldFrame field={field} env={env} error={error}>
      {(control) => (
        <Input
          {...control}
          type={type}
          inputMode={type === 'url' ? 'url' : undefined}
          placeholder={type === 'url' ? 'https://' : undefined}
          className={type === 'time' ? 'w-36' : undefined}
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => {
            const next = event.target.value.trim();
            onChange(() => next);
          }}
        />
      )}
    </FieldFrame>
  );
}

// Картинка события из набора дизайна: сетка превью и «без картинки» (ADR-05)
function ChoiceControl({ field, value, error, env, onChange }: LeafProps & { field: ChoiceField }) {
  const name = useId();
  const options = [{ value: '', label: 'Без картинки', preview: undefined }, ...field.options];
  return (
    <FieldFrame field={field} env={env} error={error}>
      {(control) => (
        <div
          role="radiogroup"
          aria-labelledby={`${control.id}-label`}
          aria-describedby={control['aria-describedby']}
          className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-2"
        >
          {options.map((option) => {
            const checked = (value ?? '') === option.value;
            return (
              <label
                key={option.value || 'none'}
                className="relative flex cursor-pointer flex-col items-center gap-1 rounded-lg bg-card p-1.5 text-center text-xs ring-1 ring-border has-checked:bg-secondary has-checked:ring-2 has-checked:ring-primary has-focus-visible:ring-3 has-focus-visible:ring-ring"
              >
                <input
                  type="radio"
                  name={name}
                  value={option.value}
                  checked={checked}
                  onChange={() => onChange(() => (option.value === '' ? null : option.value))}
                  className="sr-only"
                />
                {option.preview ? (
                  <img
                    src={illustrationSrc(env.frontendKey, option.preview)}
                    alt=""
                    loading="lazy"
                    className="size-12 object-contain"
                  />
                ) : (
                  <ImageOff aria-hidden="true" className="size-12 p-3 text-muted-foreground" />
                )}
                <span className="leading-tight">{option.label}</span>
              </label>
            );
          })}
        </div>
      )}
    </FieldFrame>
  );
}

type Upload = { key: string; name: string; progress: number; error?: string };

// Одно фото (`image`) или группа с порядком (`images`): превью, удалить, порядок, счётчик
// «3 из 6», ход загрузки и понятная ошибка (ADR-05, ADR-07)
function PhotosControl({ field, value, error, env, onChange, max }: LeafProps & { max: number }) {
  const single = field.kind === 'image';
  const ids: string[] = single
    ? typeof value === 'string' && value
      ? [value]
      : []
    : Array.isArray(value)
      ? (value as string[])
      : [];
  const [uploads, setUploads] = useState<Upload[]>([]);
  const inputId = useId();

  const listOf = (previous: unknown): string[] =>
    single
      ? typeof previous === 'string' && previous
        ? [previous]
        : []
      : Array.isArray(previous)
        ? (previous as string[])
        : [];
  // изменение списка — от прежнего значения: загрузки завершаются в любом порядке
  const commit = (change: (list: string[]) => string[]) =>
    onChange((previous) => {
      const next = change(listOf(previous));
      return single ? (next[0] ?? null) : next;
    });

  const add = async (files: File[]) => {
    const room = single ? 1 : max - ids.length;
    await Promise.all(
      files.slice(0, Math.max(room, 0)).map(async (file) => {
        const key = crypto.randomUUID();
        const update = (patch: Partial<Upload>) =>
          setUploads((list) =>
            list.map((item) => (item.key === key ? { ...item, ...patch } : item)),
          );
        setUploads((list) => [...list, { key, name: file.name, progress: 0 }]);
        const result = await uploadContentMedia(env.weddingId, file, (progress) =>
          update({ progress }),
        );
        if (result.kind === 'ok') {
          setUploads((list) => list.filter((item) => item.key !== key));
          const id = result.data.id;
          commit((list) => (single ? [id] : [...list, id].slice(0, max)));
        } else {
          update({ error: SITE_UPLOAD_ERRORS[result.kind] });
        }
      }),
    );
  };

  const move = (index: number, step: -1 | 1) =>
    commit((list) => {
      const next = [...list];
      const [moved] = next.splice(index, 1);
      next.splice(index + step, 0, moved!);
      return next;
    });

  const full = ids.length >= max;

  return (
    <FieldFrame
      field={field}
      env={env}
      error={error}
      counter={
        single ? null : (
          <span className="text-xs text-muted-foreground tabular-nums">
            {ids.length} из {max}
          </span>
        )
      }
    >
      {(control) => (
        <div
          role="group"
          aria-labelledby={`${control.id}-label`}
          aria-describedby={control['aria-describedby']}
          className="flex flex-col gap-3"
        >
          {ids.length > 0 && (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-3">
              {ids.map((id, index) => (
                <li
                  key={id}
                  className="flex flex-col gap-2 rounded-lg bg-card p-2 ring-1 ring-border"
                >
                  <img
                    src={contentMediaSrc(env.weddingId, id)}
                    alt={single ? field.label : `${field.label}, ${index + 1}`}
                    className="aspect-square w-full rounded-md bg-muted object-cover"
                  />
                  <div className="flex flex-wrap gap-1">
                    {!single && (
                      <>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={index === 0}
                          aria-label={`Раньше: фото ${index + 1}`}
                          onClick={() => move(index, -1)}
                        >
                          ←
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={index === ids.length - 1}
                          aria-label={`Позже: фото ${index + 1}`}
                          onClick={() => move(index, 1)}
                        >
                          →
                        </Button>
                      </>
                    )}
                    <Button
                      type="button"
                      size="xs"
                      variant="destructive"
                      aria-label={single ? `Убрать: ${field.label}` : `Убрать фото ${index + 1}`}
                      onClick={() => commit((list) => list.filter((other) => other !== id))}
                    >
                      Убрать
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {(!full || single) && (
            <label
              htmlFor={inputId}
              className="flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed border-input bg-card/70 px-4 py-5 text-center text-sm has-focus-visible:ring-3 has-focus-visible:ring-ring"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                void add(Array.from(event.dataTransfer.files));
              }}
            >
              <span className="font-medium">
                {single && ids.length > 0 ? 'Заменить фото' : 'Перетащите или выберите фото'}
              </span>
              <span className="text-xs text-muted-foreground">
                JPEG, PNG или WebP, до 20 МБ{single ? '' : `; можно ещё ${max - ids.length}`}
              </span>
              <input
                id={inputId}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple={!single}
                className="sr-only"
                onChange={(event) => {
                  const files = Array.from(event.target.files ?? []);
                  event.target.value = '';
                  void add(files);
                }}
              />
            </label>
          )}
          {uploads.length > 0 && (
            <ul className="flex flex-col gap-1" aria-live="polite">
              {uploads.map((upload) => (
                <li key={upload.key} className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 text-sm break-all">{upload.name}</span>
                  {upload.error ? (
                    <>
                      <span role="alert" className="text-sm text-destructive">
                        {upload.error}
                      </span>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() =>
                          setUploads((list) => list.filter((item) => item.key !== upload.key))
                        }
                      >
                        Убрать
                      </Button>
                    </>
                  ) : (
                    <progress
                      max={1}
                      value={upload.progress}
                      aria-label={`${upload.name}: ${Math.round(upload.progress * 100)}%`}
                      className="w-32"
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </FieldFrame>
  );
}
