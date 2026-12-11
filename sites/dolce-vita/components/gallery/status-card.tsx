import { useEffect, useRef } from 'react';

// Экран без формы: загрузка и «ссылка не работает», сбои сети и сервера
export function StatusCard({
  title,
  text,
  action,
  busy = false,
}: {
  title: string;
  text?: string;
  action?: { label: string; onClick: () => void };
  busy?: boolean;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  // после сбоя фокус переходит к сообщению: читалке экрана его озвучат
  useEffect(() => {
    if (!busy) headingRef.current?.focus();
  }, [busy, title]);

  return (
    <section className="invite-card" role={busy ? 'status' : undefined} aria-busy={busy}>
      <h1 ref={headingRef} tabIndex={-1}>
        {title}
      </h1>
      {text ? <p>{text}</p> : null}
      {action ? (
        <button type="button" className="invite-button" onClick={action.onClick}>
          {action.label}
        </button>
      ) : null}
    </section>
  );
}
