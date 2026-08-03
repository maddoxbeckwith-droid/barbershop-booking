import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useStaffAuth } from '../lib/auth';
import { Field, ErrorNote } from '../components/ui';

/**
 * FIXED — REAL BUG: on success this navigated to `/staff/diary`, a
 * route that has never existed. The old router had a `/staff/*`
 * wildcard so it happened to land on the diary by accident; the moment
 * routes were tightened it would have been a 404. It now goes to
 * `/staff`, which is the diary.
 *
 * Also: localStorage is wrapped, because it throws in Safari private
 * mode and took the login screen down with it.
 *
 * NEEDS TESTING: log in as staff and confirm you land on the diary.
 */
export default function StaffLogin() {
  const { save } = useStaffAuth();
  const navigate = useNavigate();
  const [slug, setSlug] = useState(() => {
    try { return localStorage.getItem('bb_last_slug') ?? ''; } catch { return ''; }
  });
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy || !slug.trim() || !password) return;
    setBusy(true); setError(null);
    try {
      const res = await api<{ token: string }>('/api/auth/staff/login', {
        method: 'POST', body: { slug: slug.trim(), password },
      });
      try { localStorage.setItem('bb_last_slug', slug.trim()); } catch { /* ignore */ }
      save(res.token);
      navigate('/staff');
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-ink-600 via-ink to-ink-900 px-6 py-12">
      <div className="w-full max-w-sm rounded-2xl bg-chalk p-8 shadow-lift">
        <h1 className="font-display text-3xl">Your day</h1>
        <p className="mt-2 text-sm text-steel">Ask your boss for the shop password.</p>

        {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}

        <div className="mt-6 space-y-4">
          <Field label="Shop" hint="The last part of your shop's booking link.">
            <input className="field font-mono text-sm" placeholder="fades-barbers" value={slug}
              autoCapitalize="none" autoCorrect="off"
              onChange={(e) => setSlug(e.target.value.toLowerCase())} />
          </Field>
          <Field label="Password">
            <input className="field" type="password" value={password}
              autoComplete="current-password"
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              onChange={(e) => setPassword(e.target.value)} />
          </Field>
        </div>

        <button onClick={submit} disabled={busy || !slug.trim() || !password} className="btn-primary mt-6 w-full">
          {busy ? 'One moment…' : 'Open my diary'}
        </button>

        <Link to="/owner/login" className="mt-6 block text-center text-sm text-steel">
          Shop owner? Log in here
        </Link>
      </div>
    </div>
  );
}
