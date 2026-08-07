import { useEffect, useState, useCallback } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { api } from '../lib/api';
import type { Booking, Summary } from '../lib/api';
import type { OwnerContext } from './OwnerLayout';
import { useOwnerAuth } from '../lib/auth';
import { money, dayjs, fmt } from '../lib/format';
import { Spinner, Empty, ErrorNote, PageHeader, Stat, PriceList, PriceRow } from '../components/ui';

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
      <PageHeader
        eyebrow="Dashboard"
        title="Today"
        sub={dayjs().tz(tz).format('dddd D MMMM')}
      />

      {error && <div className="mt-6"><ErrorNote onRetry={load}>{error}</ErrorNote></div>}

      <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Booked today" value={summary ? summary.today_count : '—'} />
        <Stat label="This week" value={summary ? summary.week_count : '—'} />
        {/* Takings is the number an owner actually opens this page for,
            so it gets the brass treatment. Exactly one per view. */}
        <Stat label="Week's takings" value={summary ? money(summary.week_revenue_pence) : '—'} tone="brass" />
        <Stat
          label="No-shows (30d)"
          value={summary ? summary.no_shows_30d : '—'}
          // The one number worth flagging: no-shows are the top
          // complaint from barbers and the first thing to act on.
          tone={summary && summary.no_shows_30d > 0 ? 'alert' : undefined}
        />
      </div>

      <p className="mt-4">
        <Link to="/owner/analytics" className="link text-sm font-medium text-brass-dark">
          See full analytics →
        </Link>
      </p>

      <h2 className="h-section mt-12">Today's diary</h2>
      <div className="mt-4">
        {!today ? <Spinner /> : today.length === 0 ? (
          <Empty
            title="Nothing booked today."
            action={<Link to="/owner/calendar" className="btn-ghost">Open the diary</Link>}
          />
        ) : (
          // Today's diary as the wall price list: time and name on the
          // left, takings in brass on the right, hairline between.
          <div className="card px-4">
            <PriceList>
              {today.map((b) => (
                <PriceRow
                  key={b.id}
                  label={
                    <>
                      <span className="mr-3 font-mono text-[13px] font-medium tabular-nums text-brass-dark">
                        {fmt(b.starts_at, 'HH:mm', tz)}
                      </span>
                      {b.customer_name}
                    </>
                  }
                  note={`${b.service_name_at_booking} · ${b.staff_name}`}
                  value={money(b.price_pence_at_booking)}
                />
              ))}
            </PriceList>
          </div>
        )}
      </div>

      {/* First-run help. An empty dashboard should tell you what to do
          next, not just sit there. */}
      {summary && summary.week_count === 0 && (
        <div className="mt-10 border-l-2 border-brass bg-cream p-5">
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

// The local Stat that used to live here is gone — Analytics had its own
// separate copy of the same thing, so the two drifted. One shared Stat
// now lives in components/ui.tsx.
