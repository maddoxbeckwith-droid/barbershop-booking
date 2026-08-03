import { ReactNode, useEffect, useState } from 'react';

/** Brass ring on a faint track, centred. Used for every load in the app. */
export function Spinner({ label = 'Loading', center = true }: { label?: string; center?: boolean }) {
  return (
    <div
      className={`flex items-center gap-3 py-12 text-steel ${center ? 'justify-center' : ''}`}
      role="status"
      aria-live="polite"
    >
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-brass/20 border-t-brass" />
      <span className="text-sm">{label}</span>
    </div>
  );
}

/**
 * Errors state what happened and what to do. They never apologise, and
 * they always offer the next action where one exists.
 */
export function ErrorNote({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div
      className="flex gap-3 rounded-lg border border-signal/25 bg-signal-light px-4 py-3.5 text-sm"
      role="alert"
    >
      <span aria-hidden="true" className="mt-0.5 shrink-0 font-medium text-signal">!</span>
      <div className="min-w-0">
        <p className="text-ink">{children}</p>
        {onRetry && (
          <button onClick={onRetry} className="link mt-2 text-sm font-medium text-signal">
            Try again
          </button>
        )}
      </div>
    </div>
  );
}

/** An empty screen is an invitation to act, not a shrug. */
export function Empty({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-steel/30 bg-chalk-light px-6 py-12 text-center">
      <p className="text-steel">{title}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

/** Label above, control, then hint OR error below. Never both. */
export function Field({
  label, hint, error, children,
}: { label: string; hint?: string; error?: string | null; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label mb-1.5 block">{label}</span>
      {children}
      {error
        ? <span className="form-error">{error}</span>
        : hint && <span className="form-hint">{hint}</span>}
    </label>
  );
}

export function Modal({
  title, onClose, children,
}: { title: string; onClose: () => void; children: ReactNode }) {
  // Escape closes; the page behind stops scrolling. On a phone this is
  // a bottom sheet, and without the scroll lock the page slides around
  // behind it while you are trying to type.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-900/60 p-0 backdrop-blur-sm sm:items-center sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg animate-fade-up overflow-y-auto rounded-t-2xl bg-white shadow-lift sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-steel/15 bg-white px-5 py-4">
          <h3>{title}</h3>
          <button
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-2xl leading-none text-steel transition-colors hover:bg-chalk hover:text-ink"
            aria-label="Close"
          >
            &times;
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

/**
 * Success flash. Green badge, dismissible, auto-hides after 3.5s.
 * Bottom-centre on a phone so it never sits under a thumb; bottom-right
 * on desktop so it never covers the form you just saved.
 */
export function Toast({ message, onDismiss }: { message: string | null; onDismiss?: () => void }) {
  const [gone, setGone] = useState(false);

  useEffect(() => {
    setGone(false);
    if (!message) return;
    const id = setTimeout(() => { setGone(true); onDismiss?.(); }, 3500);
    return () => clearTimeout(id);
  }, [message, onDismiss]);

  if (!message || gone) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-6 z-50 flex animate-fade-up items-center justify-between gap-4 rounded-lg bg-success px-4 py-3 text-sm text-white shadow-lift sm:inset-x-auto sm:right-6 sm:w-auto sm:min-w-[280px]"
    >
      <span className="flex items-center gap-2">
        <span aria-hidden="true">✓</span>
        {message}
      </span>
      <button
        onClick={() => { setGone(true); onDismiss?.(); }}
        className="shrink-0 text-lg leading-none text-white/70 transition-colors hover:text-white"
        aria-label="Dismiss"
      >
        &times;
      </button>
    </div>
  );
}
