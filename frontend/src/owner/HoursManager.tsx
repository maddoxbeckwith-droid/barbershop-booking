import { useEffect, useState } from 'react';
import { api, Hours } from '../lib/api';
import { useOwnerAuth } from '../lib/auth';
import { DAY_NAMES } from '../lib/format';
import { Spinner, ErrorNote } from '../components/ui';

type Row = { dayOfWeek: number; openTime: string; closeTime: string; isClosed: boolean };

export default function HoursManager() {
  const { token } = useOwnerAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { loadHours(); }, [token]);

  const loadHours = async () => {
    const { shop } = await api<{ shop: { slug: string } }>('/api/owner/shop', { token });
    const data = await api<{ hours: Hours[] }>(`/api/shop/${shop.slug}`);
    setRows(
      [1, 2, 3, 4, 5, 6, 0].map((d) => {
        const h = data.hours.find((x) => x.day_of_week === d);
        return {
          dayOfWeek: d,
          openTime: h?.open_time?.slice(0, 5) ?? '09:00',
          closeTime: h?.close_time?.slice(0, 5) ?? '18:00',
          isClosed: h?.is_closed ?? false,
        };
      })
    );
  };

  const save = async () => {
    if (!rows) return;
    setError(null);
    try {
      await api('/api/owner/hours', { method: 'PUT', token, body: { hours: rows } });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e) { setError((e as Error).message); }
  };

  const patch = (day: number, p: Partial<Row>) =>
    setRows((r) => r!.map((x) => (x.dayOfWeek === day ? { ...x, ...p } : x)));

  if (!rows) return <Spinner />;

  return (
    <div className="max-w-xl">
      <h1 className="font-display text-4xl">Opening hours</h1>
      <p className="mt-2 text-steel">
        Nobody can book outside these hours, whatever a barber's own rota says.
      </p>

      {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}

      <div className="card mt-8 divide-y divide-steel/15">
        {rows.map((r) => (
          <div key={r.dayOfWeek} className="flex items-center gap-3 px-4 py-3">
            <span className="w-28 font-medium">{DAY_NAMES[r.dayOfWeek]}</span>
            {r.isClosed ? (
              <span className="flex-1 text-steel">Closed</span>
            ) : (
              <span className="flex flex-1 items-center gap-2">
                <input type="time" className="field w-28 py-1" value={r.openTime}
                  onChange={(e) => patch(r.dayOfWeek, { openTime: e.target.value })} />
                <span className="text-steel">–</span>
                <input type="time" className="field w-28 py-1" value={r.closeTime}
                  onChange={(e) => patch(r.dayOfWeek, { closeTime: e.target.value })} />
              </span>
            )}
            <label className="flex items-center gap-1.5 text-sm text-steel">
              <input type="checkbox" checked={r.isClosed}
                onChange={(e) => patch(r.dayOfWeek, { isClosed: e.target.checked })} />
              Closed
            </label>
          </div>
        ))}
      </div>

      <button onClick={save} className="btn-primary mt-6">
        {saved ? 'Saved' : 'Save hours'}
      </button>
    </div>
  );
}
