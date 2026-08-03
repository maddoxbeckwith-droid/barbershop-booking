import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useOwnerAuth } from '../lib/auth';
import { Field, ErrorNote } from '../components/ui';
import { looksLikeEmail } from '../lib/format';

/**
 * Mostly unchanged. Added:
 *  - client-side email and slug validation, so the most common signup
 *    mistakes are caught before a round trip
 *  - Enter submits from the shop-name and web-address fields too
 *  - the slug field strips spaces and illegal characters as you type,
 *    rather than letting the server bounce "Fades Barbers" with a
 *    regex error the owner can't decode
 *
 * NEEDS TESTING: register a new shop, confirm you land on /owner with
 * the dashboard loaded and the shop name in the sidebar.
 */
export default function OwnerLogin() {
  const { save } = useOwnerAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [form, setForm] = useState({ email: '', password: '', shopName: '', slug: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const registering = mode === 'register';
  const slugOk = /^[a-z0-9-]{3,40}$/.test(form.slug);
  const canSubmit =
    !busy &&
    looksLikeEmail(form.email) &&
    form.password.length >= (registering ? 8 : 1) &&
    (!registering || (form.shopName.trim().length > 0 && slugOk));

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true); setError(null);
    try {
      const path = registering ? '/api/auth/owner/register' : '/api/auth/owner/login';
      const body = registering
        ? { email: form.email.trim(), password: form.password, shopName: form.shopName.trim(), slug: form.slug }
        : { email: form.email.trim(), password: form.password };
      const res = await api<{ token: string }>(path, { method: 'POST', body });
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
        <h1 className="font-display text-3xl">
          {registering ? 'Set up your shop' : 'Shop login'}
        </h1>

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
                hint="Lowercase letters, numbers and dashes. This is your booking link."
                error={form.slug && !slugOk ? 'Use 3–40 lowercase letters, numbers or dashes' : null}
              >
                <input className="field font-mono text-sm" value={form.slug} placeholder="fades-barbers"
                  autoCapitalize="none" autoCorrect="off"
                  onKeyDown={(e) => e.key === 'Enter' && submit()}
                  onChange={(e) => setForm({
                    ...form,
                    // Spaces become dashes, everything illegal is dropped.
                    slug: e.target.value.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, ''),
                  })} />
              </Field>
            </>
          )}
          <Field label="Email">
            <input className="field" type="email" autoComplete="email" inputMode="email" value={form.email}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Password" hint={registering ? 'At least 8 characters.' : undefined}>
            <input className="field" type="password" value={form.password}
              autoComplete={registering ? 'new-password' : 'current-password'}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
        </div>

        <button onClick={submit} disabled={!canSubmit} className="btn-primary mt-6 w-full">
          {busy ? 'One moment…' : registering ? 'Create shop' : 'Log in'}
        </button>

        <button
          onClick={() => { setMode(registering ? 'login' : 'register'); setError(null); }}
          className="mt-4 w-full text-sm text-steel underline underline-offset-4"
        >
          {registering ? 'I already have a shop' : 'Set up a new shop'}
        </button>

        <Link to="/staff/login" className="mt-6 block text-center text-sm text-steel">
          Barber? Log in here
        </Link>
      </div>
    </div>
  );
}
