import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useStaffAuth } from '../lib/auth';
import { Field, ErrorNote } from '../components/ui';

export default function StaffLogin() {
  const { save } = useStaffAuth();
  const navigate = useNavigate();
  const [slug, setSlug] = useState(() => localStorage.getItem('bb_last_slug') ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true); setError(null);
    try {
      const res = await api<{ token: string }>('/api/auth/staff/login', {
        method: 'POST', body: { slug, password },
      });
      localStorage.setItem('bb_last_slug', slug);
      save(res.token);
      navigate('/staff/diary');
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink px-6">
      <div className="w-full max-w-sm bg-chalk p-8">
        <h1 className="font-display text-3xl">Your day</h1>
        <p className="mt-2 text-sm text-steel">Ask your boss for the shop password.</p>

        {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}

        <div className="mt-6 space-y-4">
          <Field label="Shop">
            <input className="field font-mono text-sm" placeholder="fades-barbers" value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase())} />
          </Field>
          <Field label="Password">
            <input className="field" type="password" value={password}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              onChange={(e) => setPassword(e.target.value)} />
          </Field>
        </div>

        <button onClick={submit} disabled={busy || !slug || !password} className="btn-primary mt-6 w-full">
          {busy ? 'One moment…' : 'Open my diary'}
        </button>
      </div>
    </div>
  );
}
