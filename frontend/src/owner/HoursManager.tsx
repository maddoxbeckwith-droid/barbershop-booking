import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api';
import type { Hours } from '../lib/api';
import { useOwnerAuth } from '../lib/auth';
import { DAY_NAMES, WEEK_ORDER } from '../lib/format';
import { Spinner, ErrorNote } from '../components/ui';

type Row = { dayOfWeek: number; openTime: string; closeTime: string; isClosed: boolean };

/**
 * Fixed here:
 *  - It made two requests: /api/owner/shop just to learn the slug, then
 *    the PUBLIC /api/shop/:slug to read the hours. That meant an owner's
 *    settings screen went through the public rate limiter and broke
 *    completely for an inactive shop. There is now GET /api/owner/hours.
 *  - Neither request had a catch, so any failure left a spinner forever.
 *  - You could set a closing time earlier than the opening time and
 *    save it; the DB CHECK constraint rejected it with a raw Postgres
 *    string. Validated inline now.
 *
 * NEEDS TESTING: set Sunday closed and Saturday 08:00–14:00, save,
 * reload, confirm both stuck. Then check the public page shows them.
 */
export default function HoursManager() {
  const { token } = useOwnerAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    api<{ hours: Hours[] }>('/api/owner/hours', { token })
      .then((data) => {
        setRows(
          WEEK_ORDER.map((d) => {
            const h = data.hours.find((x) => x.day_of_week === d);
            return {
              dayOfWeek: d,
              openTime: h?.open_time?.slice(0, 5) ?? '09:00',
              closeTime: h?.close_time?.slice(0, 5) ?? '18:00',
              isClosed: h?.is_closed ?? false,
            };
          })
        );
      })
      .catch((e: Error) => setError(e.message));
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const patch = (day: number, p: Partial<Row>) =>
    setRows((r) => (r ? r.map((x) => (x.dayOfWeek === day ? { ...x, ...p } : x)) : r));

  const problem = rows?.find((r) => !r.isClosed && !(r.closeTime > r.openTime));

  const save = async () => {
    if (!rows) return;
    setError(null);
    if (problem) {
      setError(`${DAY_NAMES[problem.dayOfWeek]} closes before it opens.`);
      return;
    }
    setSaving(true);
    try {
      await api('/api/owner/hours', { method: 'PUT', token, body: { hours: rows } });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e) { setError((e as Error).message); }
    finally { setSaving(false); }
  };

  if (error && !rows) return <ErrorNote onRetry={load}>{error}</ErrorNote>;
  if (!rows) return <Spinner />;

  return (
    <div className="max-w-xl">
      <h1 className="font-display text-3xl sm:text-4xl">Opening hours</h1>
      <p className="mt-2 text-steel">
        Nobody can book outside these hours, whatever a barber's own rota says.
      </p>

      {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}

      <div className="card mt-8 divide-y divide-steel/15">
        {rows.map((r) => {
          const bad = !r.isClosed && !(r.closeTime > r.openTime);
          return (
            <div key={r.dayOfWeek} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="w-24 shrink-0 font-medium sm:w-28">{DAY_NAMES[r.dayOfWeek]}</span>
              {r.isClosed ? (
                <span className="flex-1 text-steel">Closed</span>
              ) : (
                <span className="flex flex-1 items-center gap-2">
                  <input type="time" className={`field w-28 py-1 ${bad ? 'border-signal' : ''}`}
                    value={r.openTime}
                    onChange={(e) => patch(r.dayOfWeek, { openTime: e.target.value })} />
                  <span className="text-steel">–</span>
                  <input type="time" className={`field w-28 py-1 ${bad ? 'border-signal' : ''}`}
                    value={r.closeTime}
                    onChange={(e) => patch(r.dayOfWeek, { closeTime: e.target.value })} />
                </span>
              )}
              <label className="flex shrink-0 items-center gap-1.5 text-sm text-steel">
                <input type="checkbox" checked={r.isClosed}
                  onChange={(e) => patch(r.dayOfWeek, { isClosed: e.target.checked })} />
                Closed
              </label>
            </div>
          );
        })}
      </div>

      <button onClick={save} disabled={saving || Boolean(problem)} className="btn-primary mt-6">
        {saving ? 'Saving…' : saved ? 'Saved' : 'Save hours'}
      </button>
    </div>
  );
}
