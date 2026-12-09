import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { GalleryMessages } from '@/lib/gallery/messages';

export type UnlockOutcome = 'ok' | 'wrong' | 'failed';

export function PasswordForm({
  messages,
  onSubmit,
}: {
  messages: GalleryMessages;
  onSubmit: (password: string) => Promise<UnlockOutcome>;
}) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<UnlockOutcome | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // читалка экрана озвучит, что альбом закрыт и что нужно сделать
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || password === '') return;
    setBusy(true);
    setError(null);
    const outcome = await onSubmit(password);
    setBusy(false);
    if (outcome !== 'ok') setError(outcome);
  }

  return (
    <form className="gallery-password" onSubmit={submit} noValidate>
      <h2 ref={headingRef} tabIndex={-1}>
        {messages.passwordTitle}
      </h2>
      <p id="gallery-password-hint">{messages.passwordHint}</p>
      <div className="invite-field">
        <label htmlFor="gallery-password">{messages.passwordLabel}</label>
        <input
          id="gallery-password"
          type="password"
          autoComplete="off"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          aria-describedby="gallery-password-hint gallery-password-error"
          aria-invalid={error !== null}
        />
        <p id="gallery-password-error" className="invite-error" role="alert">
          {error === 'wrong' ? messages.passwordWrong : null}
          {error === 'failed' ? messages.passwordFailed : null}
        </p>
      </div>
      <button type="submit" className="invite-button" disabled={busy}>
        {busy ? messages.passwordChecking : messages.passwordSubmit}
      </button>
    </form>
  );
}
