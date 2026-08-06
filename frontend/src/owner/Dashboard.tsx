import { useEffect, useState, useCallback } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { api } from '../lib/api';
import type { Booking, Summary } from '../lib/api';
import type { OwnerContext } from './OwnerLayout';
import { useOwnerAuth } from '../lib/auth';
import { money, dayjs, fmt } from '../lib/format';
import { Spinner, Empty, ErrorNote } from '../components/ui';

/**
 * WAS: a hardcoded "No bookings yet" placeholder that never called the
 * API. The /api/owner/summary endpoint already existed and nothing used
 * it, so an owner logging in first thing had no idea what their day
 * looked like.
 *
 * NEEDS TESTING: make a booking for today, reload this screen, confirm
 * "Today" shows 1 and the appointment appears in the list.
 */
export default function Dashboard() {
  const { token } = useOwnerAuth();
  const { shop } = useOutletContext<OwnerContext>();
  const tz = shop?.timezone ?? 'Europe/London';

  const [summary, setSummary] = useState<Summary | null>(null);
  const [today, setToday] = useState<Booking[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    const base = dayjs().tz(tz);
    const from = base.startOf('day').toISOString();
    const to = base.endOf('day').toISOString();

    Promise.all([
      api<{ summary: Summary }>('/api/owner/summary', { token }),
      api<{ bookings: Booking[] }>(`/api/owner/bookings?from=${from}&to=${to}`, { token }),
    ])
      .then(([s, b]) => {
        setSummary(s.summary);
        setToday(b.bookings.filter((x) => x.status !== 'cancelled'));
      })
      .catch((e: Error) => { setError(e.message); setToday([]); });
  }, [token, tz]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="max-w-3xl">
      <h1 className="font-display text-3xl sm:text-4xl">Today</h1>
      <p className="mt-2 text-steel">{dayjs().tz(tz).format('dddd D MMMM')}</p>

      {error && <div className="mt-6"><ErrorNote onRetry={load}>{error}</ErrorNote></div>}

      <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Booked today" value={summary ? String(summary.today_count) : '—'} />
        <Stat label="This week" value={summary ? String(summary.week_count) : '—'} />
        <Stat label="Week's takings" value={summary ? money(summary.week_revenue_pence) : '—'} />
        <Stat
          label="No-shows (30d)"
          value={summary ? String(summary.no_shows_30d) : '—'}
          // The one number worth flagging: no-shows are the top
          // complaint from barbers and the first thing to act on.
          alert={Boolean(summary && summary.no_shows_30d > 0)}
        />
      </div>

      <p className="mt-4">
        <Link to="/owner/analytics" className="link text-sm font-medium text-brass-dark">
          See full analytics →
        </Link>
      </p>

      <h2 className="mt-12 font-display text-2xl">Today's diary</h2>
      <div className="mt-4">
        {!today ? <Spinner /> : today.length === 0 ? (
          <Empty
            title="Nothing booked today."
            action={<Link to="/owner/calendar" className="btn-ghost">Open the diary</Link>}
          />
        ) : (
          <div className="card divide-y divide-steel/15">
            {today.map((b) => (
              <div key={b.id} className="flex items-center gap-4 px-4 py-3">
                <span className="font-mono text-sm font-medium text-brass-dark">{fmt(b.starts_at, 'HH:mm', tz)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{b.customer_name}</span>
                  <span className="block truncate text-sm text-steel">
                    {b.service_name_at_booking} · {b.staff_name}
                  </span>
                </span>
                <span className="shrink-0 font-display">{money(b.price_pence_at_booking)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* First-run help. An empty dashboard should tell you what to do
          next, not just sit there. */}
      {summary && summary.week_count === 0 && (
        <div className="mt-10 border-l-2 border-brass bg-chalk p-5">
          <p className="font-medium">No bookings yet? Three things to check:</p>
          <ol className="mt-3 space-y-1.5 text-sm text-steel">
            <li>1. Add your barbers and set their working hours — <Link to="/owner/staff" className="underline">Barbers</Link></li>
            <li>2. Add your services and prices — <Link to="/owner/services" className="underline">Price list</Link></li>
            <li>3. Share your booking link{shop?.slug ? <> — <code className="font-mono text-xs">/shop/{shop.slug}</code></> : ''}</li>
          </ol>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, alert }: { label: string; value: string; alert?: boolean }) {
  return (
    <div className={`card p-4 ${alert ? 'border-signal/40' : ''}`}>
      <p className="label">{label}</p>
      <p className={`mt-1 font-display text-3xl ${alert ? 'text-signal' : 'text-ink'}`}>{value}</p>
    </div>
  );
}
