import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useOwnerAuth } from '../lib/auth';
import { Field, ErrorNote } from '../components/ui';
import { looksLikeEmail } from '../lib/format';
import PasswordStrength, { isPasswordValid } from '../components/PasswordStrength';

/**
 * OWNER LOGIN / INVITE-ONLY SHOP SETUP
 *
 * Registration is now gated on an admin email + master password, both
 * checked server-side against .env. This form collects two credential
 * pairs and they are NOT the same thing:
 *
 *   Shop login    email + password   -> the account the CLIENT will use
 *   Admin access  adminEmail + adminPassword -> proves it's you creating it
 *
 * They have to be separate because `owners.email` is UNIQUE. If the gate
 * checked the owner email, the first shop would consume maddox@ and the
 * second would be rejected as a duplicate — two shops total, ever. See
 * the long comment in src/routes/auth.js.
 *
 * The admin email is remembered in localStorage (it isn't secret); the
 * admin password never is.
 *
 * NEEDS TESTING: all three cases from the brief —
 *   non-admin email + any password  -> 403 "invite-only"
 *   admin email + wrong password    -> 403 "Invalid admin password"
 *   admin email + correct password  -> shop created, lands on /owner
 */
export default function OwnerLogin() {
  const { save } = useOwnerAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [form, setForm] = useState({
    email: '',
    password: '',
    shopName: '',
    slug: '',
    adminEmail: (() => {
      try { return localStorage.getItem('bb_admin_email') ?? ''; } catch { return ''; }
    })(),
    adminPassword: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const registering = mode === 'register';
  const slugOk = /^[a-z0-9-]{3,40}$/.test(form.slug);
  // Registering enforces the full strength rules; logging in only needs
  // *a* password — an existing account created before the rules changed
  // must still be able to get in.
  const canSubmit =
    !busy &&
    looksLikeEmail(form.email) &&
    (registering ? isPasswordValid(form.password) : form.password.length > 0) &&
    (!registering ||
      (form.shopName.trim().length > 0 &&
        slugOk &&
        looksLikeEmail(form.adminEmail) &&
        form.adminPassword.length > 0));

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true); setError(null);
    try {
      const path = registering ? '/api/auth/owner/register' : '/api/auth/owner/login';
      const body = registering
        ? {
            email: form.email.trim(),
            password: form.password,
            shopName: form.shopName.trim(),
            slug: form.slug,
            adminEmail: form.adminEmail.trim(),
            adminPassword: form.adminPassword,
          }
        : { email: form.email.trim(), password: form.password };

      const res = await api<{ token: string }>(path, { method: 'POST', body });

      if (registering) {
        // Convenience only — this address is not a secret. The password
        // is deliberately never stored.
        try { localStorage.setItem('bb_admin_email', form.adminEmail.trim()); } catch { /* ignore */ }
      }
      save(res.token);
      navigate('/owner');
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-ink-600 via-ink to-ink-900 px-6 py-12">
      <div className="w-full max-w-sm rounded-2xl bg-chalk p-8 shadow-lift">
        <h1>{registering ? 'Set up a shop' : 'Shop login'}</h1>
        {registering && (
          <p className="form-hint mt-2">
            Creating a shop for a client? The email and password below are
            <strong> theirs</strong> — they'll use them to log in.
          </p>
        )}

        {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}

        <div className="mt-6 space-y-4">
          {registering && (
            <>
              <Field label="Shop name">
                <input className="field" value={form.shopName}
                  onKeyDown={(e) => e.key === 'Enter' && submit()}
                  onChange={(e) => setForm({ ...form, shopName: e.target.value })} />
              </Field>
              <Field
                label="Web address"
                hint="Lowercase letters, numbers and dashes. This is their booking link."
                error={form.slug && !slugOk ? 'Use 3–40 lowercase letters, numbers or dashes' : null}
              >
                <input className="field font-mono text-sm" value={form.slug} placeholder="fades-barbers"
                  autoCapitalize="none" autoCorrect="off"
                  onKeyDown={(e) => e.key === 'Enter' && submit()}
                  onChange={(e) => setForm({
                    ...form,
                    slug: e.target.value.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, ''),
                  })} />
              </Field>
            </>
          )}

          <Field label={registering ? "Owner's email" : 'Email'}>
            <input className="field" type="email" autoComplete="email" inputMode="email" value={form.email}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>

          <div>
            <Field
              label={registering ? "Owner's password" : 'Password'}
              hint={registering ? "Give this to the shop — they'll log in with it." : undefined}
            >
              <input className="field" type="password" value={form.password}
                autoComplete={registering ? 'new-password' : 'current-password'}
                onKeyDown={(e) => e.key === 'Enter' && submit()}
                onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </Field>
            {registering && <PasswordStrength password={form.password} />}
            {!registering && (
              <p className="mt-2 text-right">
                <Link to="/request-password-reset" className="text-sm text-steel underline underline-offset-4 hover:text-ink">
                  Forgot password?
                </Link>
              </p>
            )}
          </div>

          {/* ---------------- ADMIN GATE ----------------
              Visually separated so nobody ever confuses these with the
              client's credentials and hands over the master password. */}
          {registering && (
            <div className="rounded-lg border border-brass/30 bg-brass/5 p-4">
              <p className="label text-brass-dark">Admin access</p>
              <p className="form-hint mb-3 mt-1">
                Only invited admins can create shops.
              </p>

              <div className="space-y-3">
                <Field label="Your admin email">
                  <input className="field" type="email" inputMode="email"
                    autoComplete="off" value={form.adminEmail}
                    onKeyDown={(e) => e.key === 'Enter' && submit()}
                    onChange={(e) => setForm({ ...form, adminEmail: e.target.value })} />
                </Field>
                <Field label="Admin password">
                  <input className="field" type="password" value={form.adminPassword}
                    autoComplete="off"
                    onKeyDown={(e) => e.key === 'Enter' && submit()}
                    onChange={(e) => setForm({ ...form, adminPassword: e.target.value })} />
                </Field>
              </div>
            </div>
          )}
        </div>

        <button onClick={submit} disabled={!canSubmit} className="btn-primary mt-6 w-full">
          {busy ? 'One moment…' : registering ? 'Create shop' : 'Log in'}
        </button>

        <button
          onClick={() => { setMode(registering ? 'login' : 'register'); setError(null); }}
          className="mt-4 w-full text-sm text-steel underline underline-offset-4 hover:text-ink"
        >
          {registering ? 'Back to login' : 'Set up a new shop'}
        </button>

        <Link to="/staff/login" className="mt-6 block text-center text-sm text-steel hover:text-ink">
          Barber? Log in here
        </Link>
      </div>
    </div>
  );
}
