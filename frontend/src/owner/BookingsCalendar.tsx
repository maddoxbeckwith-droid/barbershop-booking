import { useEffect, useState, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api } from '../lib/api';
import type { Booking, Staff } from '../lib/api';
import type { OwnerContext } from './OwnerLayout';
import { useOwnerAuth } from '../lib/auth';
import { money, dayjs, fmt, DAY_SHORT } from '../lib/format';
import { Spinner, Empty, Modal, ErrorNote } from '../components/ui';

/**
 * Day view, one column per barber — the way a paper diary is laid out.
 * A month grid looks impressive in a demo and is useless at 9am on a
 * Saturday, which is when this screen actually gets opened.
 *
 * WHY IT WAS BROKEN (white screen, every time):
 *   const { shop } = useOutletContext<...>();
 * OwnerLayout rendered a nested <Routes>, not an <Outlet>, so
 * useOutletContext() returned null and destructuring `shop` off null
 * threw a TypeError during render. React then unmounted the whole tree.
 * OwnerLayout now provides a real Outlet context, and this file also
 * defends against the context being absent.
 *
 * Other fixes:
 *  - `useEffect(load, [day, token])` re-ran on every render because
 *    `day` is a fresh dayjs object; the key is now the formatted date.
 *  - The week strip started on Sunday (dayjs default). A shop week
 *    starts Monday.
 *  - When a day had zero bookings the per-barber columns disappeared
 *    entirely, so you couldn't see who was even working.
 *  - Times were rendered with the browser timezone in the modal header.
 *
 * NEEDS TESTING: navigate weeks, click a booking, mark it Done, confirm
 * the list refreshes and the status sticks after a reload.
 */
export default function BookingsCalendar() {
  const { token } = useOwnerAuth();
  const ctx = useOutletContext<OwnerContext | null>();
  const tz = ctx?.shop?.timezone ?? 'Europe/London';

  const [day, setDay] = useState(() => dayjs().tz(tz));
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [selected, setSelected] = useState<Booking | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    api<{ staff: Staff[] }>('/api/owner/staff', { token })
      .then((d) => { if (!stale) setStaff(d.staff); })
      .catch((e: Error) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [token]);

  const dayKey = day.format('YYYY-MM-DD');
  const load = useCallback(() => {
    setBookings(null);
    setError(null);
    const base = dayjs.tz(dayKey, tz);
    const from = base.startOf('day').toISOString();
    const to = base.endOf('day').toISOString();
    api<{ bookings: Booking[] }>(`/api/owner/bookings?from=${from}&to=${to}`, { token })
      .then((d) => setBookings(d.bookings))
      .catch((e: Error) => { setError(e.message); setBookings([]); });
  }, [dayKey, tz, token]);

  useEffect(() => { load(); }, [load]);

  const setStatus = async (b: Booking, status: string) => {
    try {
      await api(`/api/owner/bookings/${b.id}`, { method: 'PATCH', token, body: { status } });
      setSelected(null);
      load();
    } catch (e) {
      setError((e as Error).message);
      setSelected(null);
    }
  };

  // Monday-first week strip.
  const monday = day.subtract((day.day() + 6) % 7, 'day');
  const week = Array.from({ length: 7 }, (_, i) => monday.add(i, 'day'));

  const live = (bookings ?? []).filter((b) => b.status !== 'cancelled');
  const takings = live.reduce((sum, b) => sum + (b.price_pence_at_booking || 0), 0);

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="font-display text-3xl sm:text-4xl">Diary</h1>
        {bookings && (
          <p className="text-sm text-steel">
            {live.length} booked · <span className="font-display text-lg text-ink">{money(takings)}</span>
          </p>
        )}
      </div>

      <div className="mt-6 flex items-center gap-2">
        <button onClick={() => setDay(day.subtract(7, 'day'))} className="btn-ghost px-3 py-1.5 text-sm" aria-label="Previous week">←</button>
        <div className="grid flex-1 grid-cols-7 gap-1">
          {week.map((d) => {
            const active = d.isSame(day, 'day');
            const isToday = d.isSame(dayjs().tz(tz), 'day');
            return (
              <button key={d.format('YYYY-MM-DD')} onClick={() => setDay(d)}
                className={`tile flex-col py-2 ${
                  active ? 'tile-active' : isToday ? 'border-brass/60' : ''
                }`}>
                <span className={`label ${active ? 'text-ink/70' : ''}`}>{DAY_SHORT[d.day()]}</span>
                <span className="font-display text-lg">{d.date()}</span>
              </button>
            );
          })}
        </div>
        <button onClick={() => setDay(day.add(7, 'day'))} className="btn-ghost px-3 py-1.5 text-sm" aria-label="Next week">→</button>
      </div>

      <p className="mt-6 font-display text-2xl">{day.format('dddd D MMMM')}</p>

      {error && <div className="mt-4"><ErrorNote onRetry={load}>{error}</ErrorNote></div>}

      <div className="mt-4">
        {!bookings ? <Spinner /> : staff.length === 0 ? (
          <Empty title="No barbers yet. Add one before anything can be booked." />
        ) : (
          // Columns always render, even on an empty day: an owner needs
          // to see who is on and who is free, not just a blank box.
          // Horizontal scroll on mobile keeps each column readable
          // instead of squeezing six barbers into 375px.
          <div className="-mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0">
            <div
              className="grid gap-4"
              style={{ gridTemplateColumns: `repeat(${Math.max(staff.length, 1)}, minmax(160px, 1fr))` }}
            >
              {staff.map((s) => {
                const theirs = live
                  .filter((b) => b.staff_id === s.id)
                  .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
                return (
                  // Each barber gets its own tinted column so the eye
                  // can tell them apart at a glance — six unbounded
                  // stacks of white cards all look like one list.
                  <div key={s.id} className="rounded-lg bg-chalk-light p-3">
                    <p className="label border-b border-steel/20 pb-2 text-ink">{s.name}</p>
                    <div className="mt-3 space-y-2">
                      {theirs.length === 0 && (
                        <p className="py-3 text-center text-sm text-steel-light">Free all day</p>
                      )}
                      {theirs.map((b) => (
                        <button key={b.id} onClick={() => setSelected(b)}
                          className={`card-interactive w-full border-l-4 border-l-brass p-3 text-left ${b.status === 'no_show' ? 'border-l-signal opacity-60' : ''}`}>
                          <span className="font-mono text-sm font-medium text-brass-dark">
                            {fmt(b.starts_at, 'HH:mm', tz)}
                          </span>
                          <span className="mt-0.5 block truncate font-medium">{b.customer_name}</span>
                          <span className="block truncate text-[13px] text-steel">{b.service_name_at_booking}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {selected && (
        <Modal title={selected.customer_name} onClose={() => setSelected(null)}>
          <dl className="space-y-2 text-sm">
            {[
              ['When', fmt(selected.starts_at, 'dddd D MMM, HH:mm', tz)],
              ['Barber', selected.staff_name ?? '—'],
              ['Service', selected.service_name_at_booking],
              ['Price', money(selected.price_pence_at_booking)],
              ['Email', selected.customer_email],
              ['Phone', selected.customer_phone ?? '—'],
              ['Status', selected.status.replace('_', ' ')],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 border-b border-steel/15 pb-2">
                <dt className="shrink-0 text-steel">{k}</dt>
                <dd className="truncate text-right font-medium">{v}</dd>
              </div>
            ))}
          </dl>
          {selected.notes && (
            <p className="mt-4 border-l-2 border-brass bg-chalk p-3 text-sm">{selected.notes}</p>
          )}
          <div className="mt-5 flex flex-wrap gap-2">
            <button onClick={() => setStatus(selected, 'completed')} className="btn-primary py-2 text-sm">Done</button>
            <button onClick={() => setStatus(selected, 'no_show')} className="btn-ghost py-2 text-sm">No-show</button>
            <button onClick={() => setStatus(selected, 'cancelled')} className="btn-ghost py-2 text-sm text-signal">Cancel</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
