/* eslint-disable @next/next/no-img-element -- ссылки на фото временные и подписанные API: оптимизатор Next.js к ним не подходит */
import { useEffect, useRef } from 'react';
import type { PublicPhoto } from '@wedding/contracts';
import type { GalleryMessages } from '@/lib/gallery/messages';

const SWIPE_DISTANCE = 50;

// Просмотр одного фото на весь экран: стрелки, Esc, свайп. Фокус остаётся внутри окна,
// а после закрытия возвращается на фото, с которого окно открыли.
export function Lightbox({
  photos,
  index,
  messages,
  onChange,
  onClose,
}: {
  photos: readonly PublicPhoto[];
  index: number;
  messages: GalleryMessages;
  onChange: (index: number) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const touchStart = useRef<number | null>(null);
  const photo = photos[index];
  const last = photos.length - 1;

  const go = (next: number) => {
    if (next >= 0 && next <= last) onChange(next);
  };

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      else if (event.key === 'ArrowLeft') go(index - 1);
      else if (event.key === 'ArrowRight') go(index + 1);
      else if (event.key === 'Tab') {
        // Tab ходит по кнопкам окна и не уходит на страницу под ним
        const buttons =
          dialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
        if (!buttons || buttons.length === 0) return;
        const first = buttons[0]!;
        const lastButton = buttons[buttons.length - 1]!;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          lastButton.focus();
        } else if (!event.shiftKey && document.activeElement === lastButton) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  if (!photo) return null;

  return (
    <div
      ref={dialogRef}
      className="gallery-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={messages.lightboxLabel}
      onTouchStart={(event) => {
        touchStart.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        const start = touchStart.current;
        const end = event.changedTouches[0]?.clientX;
        touchStart.current = null;
        if (start === null || end === undefined) return;
        if (end - start > SWIPE_DISTANCE) go(index - 1);
        else if (start - end > SWIPE_DISTANCE) go(index + 1);
      }}
    >
      <button ref={closeRef} type="button" className="gallery-lightbox-close" onClick={onClose}>
        {messages.close}
      </button>
      {/* размеры известны заранее: картинка не прыгает при загрузке */}
      <img
        key={photo.id}
        src={photo.displayUrl}
        width={photo.width}
        height={photo.height}
        alt={messages.photoOf(index + 1, photos.length)}
      />
      <p className="gallery-lightbox-count" aria-live="polite">
        {messages.photoOf(index + 1, photos.length)}
      </p>
      <button
        type="button"
        className="gallery-lightbox-nav gallery-lightbox-prev"
        onClick={() => go(index - 1)}
        disabled={index === 0}
        aria-label={messages.previous}
      >
        ‹
      </button>
      <button
        type="button"
        className="gallery-lightbox-nav gallery-lightbox-next"
        onClick={() => go(index + 1)}
        disabled={index === last}
        aria-label={messages.next}
      >
        ›
      </button>
    </div>
  );
}
