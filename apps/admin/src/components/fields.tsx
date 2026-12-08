import { useId, type ComponentProps, type ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const CONTROL_CLASS =
  'w-full rounded-lg border border-input bg-transparent px-2.5 py-1 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm';

interface FieldProps {
  label: string;
  error?: string | undefined;
  hint?: ReactNode;
}

// Подпись, подсказка и ошибка, связанные с полем для чтения с экрана
function Field({
  label,
  error,
  hint,
  children,
}: FieldProps & {
  children: (control: {
    id: string;
    'aria-invalid': boolean;
    'aria-describedby': string | undefined;
  }) => ReactNode;
}) {
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].join(' ').trim();

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children({
        id,
        'aria-invalid': Boolean(error),
        'aria-describedby': describedBy || undefined,
      })}
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function TextField({ label, error, hint, ...props }: FieldProps & ComponentProps<'input'>) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(control) => <Input {...props} {...control} />}
    </Field>
  );
}

export function TextAreaField({
  label,
  error,
  hint,
  ...props
}: FieldProps & ComponentProps<'textarea'>) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(control) => <textarea rows={3} className={CONTROL_CLASS} {...props} {...control} />}
    </Field>
  );
}

// Встроенный список браузера: для сотен часовых поясов он удобнее, особенно на телефоне
export function NativeSelectField({
  label,
  error,
  hint,
  ...props
}: FieldProps & ComponentProps<'select'>) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(control) => <select className={`h-8 ${CONTROL_CLASS}`} {...props} {...control} />}
    </Field>
  );
}

export function SelectField({
  label,
  error,
  hint,
  name,
  items,
  defaultValue,
}: FieldProps & {
  name: string;
  items: { value: string; label: string }[];
  defaultValue: string;
}) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(control) => (
        <Select name={name} items={items} defaultValue={defaultValue}>
          <SelectTrigger {...control} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}

export function CheckboxField({
  label,
  ...props
}: { label: string } & Omit<ComponentProps<'input'>, 'type'>) {
  return (
    <label className="flex items-center gap-2">
      <input type="checkbox" className="size-4 accent-primary" {...props} />
      {label}
    </label>
  );
}
