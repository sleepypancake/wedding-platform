import type { AccountLink } from '@wedding/contracts';
import { useState } from 'react';
import { TextField } from '@/components/fields';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { formatDateTime } from '@/lib/event-date';

// Ссылка показывается один раз: в базе лежит только хеш токена
export function LinkDialog({
  email,
  link,
  onClose,
}: {
  email: string;
  link: AccountLink;
  onClose: () => void;
}) {
  const [copy, setCopy] = useState<'copied' | 'failed' | null>(null);
  // токен после «#»: такая часть адреса не уходит на сервер и не попадает в логи
  const url = `${window.location.origin}/accept-link#${link.token}`;

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopy('copied');
    } catch {
      setCopy('failed');
    }
  };

  return (
    // щелчок мимо окна не должен потерять ссылку
    <Dialog open disablePointerDismissal onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ссылка для пароля</DialogTitle>
          <DialogDescription>
            Отправьте её только владельцу почты {email}: кто откроет ссылку, тот и задаст пароль.
            Она показывается один раз и действует до {formatDateTime(link.expiresAt)}. Ссылки,
            отправленные этому человеку раньше, больше не действуют.
          </DialogDescription>
        </DialogHeader>
        <TextField
          label="Ссылка"
          readOnly
          value={url}
          onFocus={(event) => event.currentTarget.select()}
        />
        <Button onClick={() => void copyUrl()}>Скопировать</Button>
        <p role="status">
          {copy === 'copied' && 'Скопировано'}
          {copy === 'failed' && 'Не удалось скопировать. Выделите ссылку и скопируйте вручную'}
        </p>
      </DialogContent>
    </Dialog>
  );
}
