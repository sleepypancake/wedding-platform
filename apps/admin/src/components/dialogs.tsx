import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

// на телефоне длинная форма прокручивается внутри окна
export const CONTENT_CLASS = 'max-h-[calc(100svh-2rem)] overflow-y-auto';
// окно для длинной формы или списка: на компьютере шире обычного
export const WIDE_CLASS = 'sm:max-w-lg';

interface DialogProps {
  title: string;
  description?: ReactNode;
  pending: boolean;
  error?: string | undefined;
  onClose: () => void;
}

const ErrorText = ({ children }: { children: string }) => (
  <p role="alert" className="text-destructive">
    {children}
  </p>
);

// Диалоги монтируются только открытыми: поля и ошибки каждый раз начинаются с нуля
export function FormDialog({
  title,
  description,
  pending,
  error,
  onClose,
  submitLabel,
  onSubmit,
  wide = false,
  children,
}: DialogProps & {
  submitLabel: string;
  onSubmit: (form: HTMLFormElement) => void;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={wide ? `${CONTENT_CLASS} ${WIDE_CLASS}` : CONTENT_CLASS}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit(event.currentTarget);
          }}
        >
          {children}
          {error && <ErrorText>{error}</ErrorText>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Отмена
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? 'Сохраняем…' : submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ConfirmDialog({
  title,
  description,
  pending,
  error,
  onClose,
  confirmLabel,
  destructive = false,
  onConfirm,
}: DialogProps & { confirmLabel: string; destructive?: boolean; onConfirm: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={CONTENT_CLASS}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {error && <ErrorText>{error}</ErrorText>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Отмена
          </Button>
          <Button
            variant={destructive ? 'destructive' : 'default'}
            disabled={pending}
            onClick={onConfirm}
          >
            {pending ? 'Выполняем…' : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
