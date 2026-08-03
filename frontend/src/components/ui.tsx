import { ReactNode, useEffect } from 'react';

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 py-12 text-steel" role="status" aria-live="polite">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-steel/30 border-t-enamel" />
      <span className="text-sm">{label}</span>
    </div>
  );
}

/** Errors state what happened and what to do. They never apologise. */
export function ErrorNote({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div className="border-l-2 border-signal bg-signal/5 px-4 py-3 text-sm" role="alert">
      <p className="text-ink">{children}</p>
      {onRetry && (
        <button onClick={onRetry} className="mt-2 text-sm font-medium underline">
          Try again
        </button>
      )}
    </div>
  );
}

/** An empty screen is an invitation to act, not a shrug. */
export function Empty({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="border border-dashed border-steel/40 px-6 py-12 text-center">
      <p className="text-steel">{title}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Field({
  label, hint, error, children,
}: { label: string; hint?: string; error?: string | null; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label mb-1.5 block">{label}</span>
      {children}
      {error
        ? <span className="mt-1 block text-xs text-signal">{error}</span>
        : hint && <span className="mt-1 block text-xs text-steel">{hint}</span>}
    </label>
  );
}

export function Modal({
  title, onClose, children,
}: { title: string; onClose: () => void; children: ReactNode }) {
  // Escape closes, and the page behind stops scrolling while it's open.
  // On a phone the modal is a bottom sheet; without the scroll lock the
  // page underneath slides around behind it.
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-0 sm:items-center sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto bg-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 flex items-center justify-between border-b border-steel/25 bg-white px-5 py-4">
          <h3 className="font-display text-xl">{title}</h3>
          <button onClick={onClose} className="text-2xl leading-none text-steel hover:text-ink" aria-label="Close">
            &times;
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

/** Small green flash used after a save. Sits out of the way on mobile. */
export function Toast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p className="fixed inset-x-4 bottom-6 z-50 bg-enamel px-4 py-2 text-center text-sm text-chalk sm:inset-x-auto sm:right-6 sm:text-left">
      {message}
    </p>
  );
}
