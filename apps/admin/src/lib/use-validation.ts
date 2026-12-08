import { useState } from 'react';

// ровно то, что нужно от Zod-схемы из @wedding/contracts
interface Schema<T> {
  safeParse(
    value: unknown,
  ): { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[] }[] } };
}

// Проверка формы до отправки: ошибки по полям и переход к первому неверному
export function useValidation<Field extends string>(messages: Record<Field, string>) {
  const [invalid, setInvalid] = useState<Field[]>([]);

  const fail = (form: HTMLFormElement, fields: Field[]) => {
    setInvalid(fields);
    form.querySelector<HTMLElement>(`[name="${fields[0]}"]`)?.focus();
  };

  return {
    error: (field: Field) => (invalid.includes(field) ? messages[field] : undefined),
    fail,
    validate<T>(form: HTMLFormElement, schema: Schema<T>, values: unknown): T | null {
      const result = schema.safeParse(values);
      if (!result.success) {
        fail(form, [...new Set(result.error.issues.map((issue) => issue.path[0] as Field))]);
        return null;
      }
      setInvalid([]);
      return result.data;
    },
  };
}

export const formValues = (form: HTMLFormElement): Record<string, string> =>
  Object.fromEntries(new FormData(form)) as Record<string, string>;
