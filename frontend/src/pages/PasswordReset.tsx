import { useState } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { looksLikeEmail } from '../lib/format';
import { Field, ErrorNote } from '../components/ui';
import PasswordStrength, { isPasswordValid } from '../components/PasswordStrength';

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-ink-600 via-ink to-ink-900 px-6 py-12">
      <div className="w-full max-w-sm rounded-2xl bg-chalk p-8 shadow-lift">
        <Link to="/" className="font-display text-lg text-ink">
          FLO<span className="text-brass">BOOKIT</span>
        </Link>
        <h1 className="mt-4 text-3xl">{title}</h1>
        {children}
      </div>
    </div>
  );
}

/* =================== STEP 1: ASK FOR A LINK =================== */

export function RequestPasswordReset() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!looksLikeEmail(email) || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api('/api/auth/request-password-reset', {
        method: 'POST',
        body: { email: email.trim() },
      });
      setSent(true);
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <Shell title="Check your email">
        <div className="mt-4">
          <p className="text-steel">
            If there's an account for <strong className="text-ink">{email.trim()}</strong>,
            a reset link is on its way. It works once and expires in an hour.
          </p>
          {/* Deliberately says "if there's an account". Confirming that an
              address IS registered turns this form into a free tool for
              checking which of a leaked email list uses the product. */}
          <p className="form-hint mt-4">
            Nothing after a few minutes? Check spam, then try again.
          </p>
          <Link to="/owner/login" className="btn-primary mt-6 w-full">Back to login</Link>
        </div>
      </Shell>
    );
  }

  return (
    <Shell title="Forgot your password?">
      <p className="form-hint mb-6 mt-2">
        We'll email you a link to choose a new one.
      </p>

      {error && <div className="mb-4"><ErrorNote>{error}</ErrorNote></div>}

      <form onSubmit={submit} noValidate>
        <Field label="Email">
          <input
            className="field" type="email" inputMode="email" autoComplete="email"
            value={email} onChange={(e) => setEmail(e.target.value)} autoFocus
          />
        </Field>

        <button type="submit" disabled={busy || !looksLikeEmail(email)} className="btn-primary mt-6 w-full">
          {busy ? 'Sending…' : 'Send reset link'}
        </button>
      </form>

      <Link to="/owner/login" className="mt-5 block text-center text-sm text-steel hover:text-ink">
        Back to login
      </Link>
    </Shell>
  );
}

/* =================== STEP 2: CHOOSE A NEW ONE =================== */

export default function PasswordReset() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') || '';

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const strong = isPasswordValid(password);
  const matches = password !== '' && password === confirm;
  const canSubmit = !busy && strong && matches && token !== '';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      await api('/api/auth/reset-password', {
        method: 'POST',
        body: { token, newPassword: password },
      });
      setDone(true);
      // Land them on login with the success visible, rather than
      // bouncing instantly and leaving them wondering if it worked.
      setTimeout(() => navigate('/owner/login'), 1800);
    } catch (err) {
      setError((err as ApiError).message);
      setBusy(false);
    }
  };

  if (!token) {
    return (
      <Shell title="Link not valid">
        <p className="mt-4 text-steel">
          That reset link is missing its token. Links expire after an hour
          and only work once.
        </p>
        <Link to="/request-password-reset" className="btn-primary mt-6 w-full">
          Request a new link
        </Link>
      </Shell>
    );
  }

  if (done) {
    return (
      <Shell title="Password changed">
        <div className="mt-4 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success/10 text-2xl text-success" aria-hidden="true">
            ✓
          </span>
          <p className="mt-4 text-steel">Taking you to the login screen…</p>
          <Link to="/owner/login" className="btn-primary mt-6 w-full">Log in now</Link>
        </div>
      </Shell>
    );
  }

  return (
    <Shell title="Choose a new password">
      {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}

      <form onSubmit={submit} noValidate className="mt-6">
        <Field label="New password">
          <input
            className="field" type="password" autoComplete="new-password"
            value={password} onChange={(e) => setPassword(e.target.value)} autoFocus
          />
        </Field>
        <PasswordStrength password={password} />

        <div className="mt-5">
          <Field
            label="Confirm password"
            error={touched && confirm !== '' && !matches ? "Those don't match" : null}
          >
            <input
              className={`field ${touched && confirm !== '' && !matches ? 'field-error' : ''}`}
              type="password" autoComplete="new-password"
              value={confirm} onChange={(e) => setConfirm(e.target.value)}
              onBlur={() => setTouched(true)}
            />
          </Field>
        </div>

        <button type="submit" disabled={!canSubmit} className="btn-primary mt-6 w-full">
          {busy ? 'Saving…' : 'Reset password'}
        </button>
      </form>

      <Link to="/owner/login" className="mt-5 block text-center text-sm text-steel hover:text-ink">
        Back to login
      </Link>
    </Shell>
  );
}
