import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useOwnerAuth } from '../lib/auth';
import { Field, ErrorNote } from '../components/ui';

export default function OwnerLogin() {
  const { save } = useOwnerAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [form, setForm] = useState({ email: '', password: '', shopName: '', slug: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true); setError(null);
    try {
      const path = mode === 'login' ? '/api/auth/owner/login' : '/api/auth/owner/register';
      const body = mode === 'login'
        ? { email: form.email, password: form.password }
        : form;
      const res = await api<{ token: string }>(path, { method: 'POST', body });
      save(res.token);
      navigate('/owner');
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-enamel px-6">
      <div className="w-full max-w-sm bg-chalk p-8">
        <h1 className="font-display text-3xl">
          {mode === 'login' ? 'Shop login' : 'Set up your shop'}
        </h1>

        {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}

        <div className="mt-6 space-y-4">
          {mode === 'register' && (
            <>
              <Field label="Shop name">
                <input className="field" value={form.shopName}
                  onChange={(e) => setForm({ ...form, shopName: e.target.value })} />
              </Field>
              <Field label="Web address" hint="Lowercase letters, numbers and dashes. This is your booking link.">
                <input className="field font-mono text-sm" value={form.slug} placeholder="fades-barbers"
                  onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase() })} />
              </Field>
            </>
          )}
          <Field label="Email">
            <input className="field" type="email" autoComplete="email" value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Password" hint={mode === 'register' ? 'At least 8 characters.' : undefined}>
            <input className="field" type="password" value={form.password}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
        </div>

        <button onClick={submit} disabled={busy} className="btn-primary mt-6 w-full">
          {busy ? 'One moment…' : mode === 'login' ? 'Log in' : 'Create shop'}
        </button>

        <button
          onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(null); }}
          className="mt-4 w-full text-sm text-steel underline underline-offset-4"
        >
          {mode === 'login' ? 'Set up a new shop' : 'I already have a shop'}
        </button>

        <Link to="/staff/login" className="mt-6 block text-center text-sm text-steel">
          Barber? Log in here
        </Link>
      </div>
    </div>
  );
}
