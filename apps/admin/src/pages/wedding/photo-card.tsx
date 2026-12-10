import type { Album, Photo } from '@wedding/contracts';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { formatBytes, STATUS_NAMES } from '@/lib/gallery';
import { PHOTO_STATUS_TONES } from '@/lib/status-tones';

// Одно фото для пары: статус проверки, кто загрузил и действия. Решает всегда API.
export function PhotoCard({
  photo,
  index,
  albums,
  busy,
  onDecide,
  onMove,
  onDelete,
  downloadHref,
}: {
  photo: Photo;
  // номер в списке: подписи кнопок различимы для чтения с экрана
  index: number;
  // другие альбомы, в которые фото можно перенести; null — перенос не показывается
  albums: Album[] | null;
  busy: boolean;
  onDecide: (status: 'APPROVED' | 'REJECTED') => void;
  onMove: (albumId: string) => void;
  onDelete: () => void;
  downloadHref: string;
}) {
  const label = `Фото ${index}`;

  return (
    <Card size="sm">
      {/* размеры известны заранее: сетка не прыгает при загрузке */}
      <img
        src={photo.thumbUrl}
        width={photo.width}
        height={photo.height}
        loading="lazy"
        alt={label}
        className="h-48 w-full object-cover"
      />
      <CardContent className="flex flex-col gap-2">
        <p>
          <StatusBadge tone={PHOTO_STATUS_TONES[photo.status]}>
            {STATUS_NAMES[photo.status]}
          </StatusBadge>
        </p>
        <p className="text-muted-foreground break-words">
          {photo.uploadedBy ? `От гостей: ${photo.uploadedBy.householdName}` : 'Загрузила пара'}
          {' · '}
          {formatBytes(photo.sizeBytes)}
        </p>
        <div className="flex flex-wrap gap-2">
          {photo.status !== 'APPROVED' && (
            <Button
              size="sm"
              disabled={busy}
              aria-label={`Одобрить: ${label}`}
              onClick={() => onDecide('APPROVED')}
            >
              Одобрить
            </Button>
          )}
          {photo.status !== 'REJECTED' && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              aria-label={`Отклонить: ${label}`}
              onClick={() => onDecide('REJECTED')}
            >
              Отклонить
            </Button>
          )}
          <a
            href={downloadHref}
            download
            aria-label={`Скачать оригинал: ${label}`}
            className="inline-flex h-7 items-center rounded-lg border px-2.5 text-[0.8rem] underline-offset-4 hover:underline"
          >
            Оригинал
          </a>
          <Button
            size="sm"
            variant="destructive"
            disabled={busy}
            aria-label={`Удалить: ${label}`}
            onClick={onDelete}
          >
            Удалить
          </Button>
        </div>
        {albums && albums.length > 0 && (
          <label className="flex flex-col gap-1">
            <span className="text-muted-foreground">Перенести в альбом</span>
            <select
              className="h-8 w-full rounded-lg border border-input bg-transparent px-2 text-base md:text-sm"
              value=""
              disabled={busy}
              aria-label={`Перенести в альбом: ${label}`}
              onChange={(event) => event.target.value && onMove(event.target.value)}
            >
              <option value="">Выберите альбом</option>
              {albums.map((album) => (
                <option key={album.id} value={album.id}>
                  {album.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </CardContent>
    </Card>
  );
}
