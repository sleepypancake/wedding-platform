import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { downloadFile, exportFileName, type FileFormat } from '@/lib/table-file';

const FORMATS: { value: FileFormat; label: string; hint: string }[] = [
  { value: 'xlsx', label: 'Excel (XLSX)', hint: 'Лучше для Excel и Numbers' },
  {
    value: 'csv',
    label: 'CSV',
    hint: 'Для других программ; русский Excel открывает его без настройки',
  },
];

// Выгрузка в файл: напоминает о личных данных и даёт выбрать формат (ADR-04)
export function ExportDialog({
  title,
  kind,
  weddingName,
  note,
  build,
  onClose,
}: {
  title: string;
  // вид выгрузки в имени файла: «Гости», «Ответы»
  kind: string;
  weddingName: string;
  note?: string;
  build: (format: FileFormat) => Promise<Blob> | Blob;
  onClose: () => void;
}) {
  const [format, setFormat] = useState<FileFormat>('xlsx');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function download() {
    setPending(true);
    setError(undefined);
    try {
      downloadFile(exportFileName(weddingName, kind, new Date(), format), await build(format));
      onClose();
    } catch {
      setError('Не получилось собрать файл. Попробуйте ещё раз');
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            В файле личные данные гостей{note ? `: ${note}` : ''}. Храните его бережно и не
            отправляйте посторонним.
          </DialogDescription>
        </DialogHeader>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 font-medium">Формат файла</legend>
          {FORMATS.map((item) => (
            <label key={item.value} className="flex items-start gap-2">
              <input
                type="radio"
                name="format"
                className="mt-1 size-4 accent-primary"
                checked={format === item.value}
                onChange={() => setFormat(item.value)}
              />
              <span>
                {item.label}
                <span className="block text-xs text-muted-foreground">{item.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Отмена
          </Button>
          <Button type="button" disabled={pending} onClick={() => void download()}>
            {pending ? 'Собираем…' : 'Скачать'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
