import { useEffect, useState, useCallback } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api, ApiError, assetUrl } from '../lib/api';
import type { Booking, Staff } from '../lib/api';
import { useStaffAuth } from '../lib/auth';
import { money, dayjs, fmt } from '../lib/format';
import { Spinner, Empty, Modal, ErrorNote } from '../components/ui';

/**
 * Built for a barber holding a phone between cuts: big times, one
 * column, today by default. Everything else is secondary.
 *
 * WHY IT WAS BLANK:
 *  1. The diary fetch had a `.then` and no `.catch`. Any failure — an
 *     expired 12-hour staff token being the common one — left
 *     `bookings` at null forever, which renders as a spinner that never
 *     stops. That reads as "blank" to anyone using it.
 *  2. The barbers fetch called `clear()` on ANY error, so a momentary
 *     network blip logged the barber out mid-shift.
 *  3. A stale `bb_staff_id` in localStorage (barber deleted, or the
 *     phone used at a different shop) silently returned no bookings
 *     with no explanation and no way to re-pick.
 *  4. Times rendered in the browser's timezone, not the shop's.
 *
 * NEEDS TESTING: log in as staff, confirm the barber picker appears,
 * pick one, confirm today's bookings list. Then stop the API and
 * confirm you get an error with a Try again button, not a spinner.
 */
export default function StaffDiary() {
  const { token, clear } = useStaffAuth();
  const navigate = useNavigate();

  const [tz, setTz] = useState<string>('Europe/London');
  const [staff, setStaff] = useState<Staff[] | null>(null);
  const [me, setMe] = useState<string | null>(() => {
    try { return localStorage.getItem('bb_staff_id'); } catch { return null; }
  });
  const [day, setDay] = useState(() => dayjs());
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [selected, setSelected] = useState<Booking | null>(null);
  const [error, setError] = useState<string | null>(null);

  // ---- who works here + which timezone the shop runs on ----
  useEffect(() => {
    if (!token) return;
    let stale = false;

    api<{ shop: { timezone: string } }>('/api/staff/shop', { token })
      .then((d) => { if (!stale && d.shop?.timezone) setTz(d.shop.timezone); })
      .catch(() => { /* fall back to Europe/London; not worth an error */ });

    api<{ staff: Staff[] }>('/api/staff/barbers', { token })
      .then((d) => {
        if (stale) return;
        setStaff(d.staff);
        // A saved barber id that no longer exists must not strand the
        // screen on an empty diary.
        setMe((current) => (current && d.staff.some((s) => s.id === current) ? current : null));
      })
      .catch((e) => {
        if (stale) return;
        // Only a real auth failure logs you out. Everything else shows
        // an error you can retry.
        if ((e as ApiError).status === 401 || (e as ApiError).status === 403) clear();
        else { setStaff([]); setError((e as Error).message); }
      });

    return () => { stale = true; };
  }, [token, clear]);

  // ---- the diary itself ----
  const dayKey = day.format('YYYY-MM-DD');
  const load = useCallback(() => {
    if (!token || !me) return;
    setBookings(null);
    setError(null);
    const base = dayjs.tz(dayKey, tz);
    const from = base.startOf('day').toISOString();
    const to = base.endOf('day').toISOString();
    api<{ bookings: Booking[] }>(`/api/staff/diary?staffId=${me}&from=${from}&to=${to}`, { token })
      .then((d) => setBookings(d.bookings))
      .catch((e) => {
        if ((e as ApiError).status === 401) { clear(); return; }
        setBookings([]);
        setError((e as Error).message);
      });
  }, [token, me, dayKey, tz, clear]);

  useEffect(() => { load(); }, [load]);

  const mark = async (b: Booking, status: string) => {
    try {
      await api(`/api/staff/bookings/${b.id}/status`, { method: 'PATCH', token, body: { status } });
      setSelected(null);
      load();
    } catch (e) {
      setError((e as Error).message);
      setSelected(null);
    }
  };

  if (!token) return <Navigate to="/staff/login" replace />;

  const logOut = () => {
    try { localStorage.removeItem('bb_staff_id'); } catch { /* ignore */ }
    clear();
    navigate('/staff/login');
  };

  // ---- pick which chair you are, once ----
  if (!me) {
    return (
      <div className="mx-auto max-w-sm px-6 py-16">
        <h1 className="font-display text-3xl">Which one are you?</h1>
        {error && <div className="mt-4"><ErrorNote onRetry={() => window.location.reload()}>{error}</ErrorNote></div>}
        {!staff ? <Spinner /> : staff.length === 0 ? (
          <div className="mt-6">
            <Empty
              title="No barbers have been added to this shop yet. The owner needs to add you first."
              action={<button onClick={logOut} className="btn-ghost">Log out</button>}
            />
          </div>
        ) : (
          <div className="mt-6 space-y-2">
            {staff.map((s) => (
              <button key={s.id}
                onClick={() => {
                  try { localStorage.setItem('bb_staff_id', s.id); } catch { /* ignore */ }
                  setMe(s.id);
                }}
                className="card-interactive flex w-full items-center gap-3 p-3 text-left">
                {assetUrl(s.photo_url)
                  ? <img src={assetUrl(s.photo_url)} alt="" className="avatar h-12 w-12" />
                  : <div className="avatar flex h-12 w-12 items-center justify-center bg-brass/15 font-display text-lg text-brass-dark">{s.name.charAt(0)}</div>}
                <span className="font-medium">{s.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  const myName = staff?.find((s) => s.id === me)?.name ?? 'Your diary';
  const isToday = day.isSame(dayjs(), 'day');
  const takings = (bookings ?? [])
    .filter((b) => b.status !== 'cancelled')
    .reduce((sum, b) => sum + (b.price_pence_at_booking || 0), 0);

  return (
    <div className="mx-auto min-h-screen max-w-lg px-5 py-8">
      <div className="flex items-baseline justify-between gap-4">
        <div>
          <button
            onClick={() => { try { localStorage.removeItem('bb_staff_id'); } catch { /* ignore */ } setMe(null); }}
            className="label hover:text-ink"
          >
            {myName} ▾
          </button>
          <h1 className="font-display text-3xl">
            {isToday ? 'Today' : day.format('ddd D MMM')}
          </h1>
        </div>
        <button onClick={logOut} className="shrink-0 text-sm text-steel underline underline-offset-4">
          Log out
        </button>
      </div>

      <div className="mt-4 flex items-center gap-2">
        <button onClick={() => setDay(day.subtract(1, 'day'))} className="btn-ghost px-3 py-1.5 text-sm" aria-label="Previous day">←</button>
        <button onClick={() => setDay(dayjs())} className="btn-ghost flex-1 py-1.5 text-sm">Today</button>
        <button onClick={() => setDay(day.add(1, 'day'))} className="btn-ghost px-3 py-1.5 text-sm" aria-label="Next day">→</button>
      </div>

      {error && <div className="mt-4"><ErrorNote onRetry={load}>{error}</ErrorNote></div>}

      <div className="mt-6">
        {!bookings ? <Spinner label="Loading the diary" /> : bookings.length === 0 ? (
          <Empty title={isToday ? 'Nothing booked today.' : 'Nothing booked that day.'} />
        ) : (
          <>
            <div className="space-y-2">
              {bookings.map((b) => (
                <button key={b.id} onClick={() => setSelected(b)}
                  className="card-interactive flex w-full items-center gap-4 p-4 text-left">
                  <span className="font-mono text-lg font-medium text-brass-dark">
                    {fmt(b.starts_at, 'HH:mm', tz)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{b.customer_name}</span>
                    <span className="block truncate text-sm text-steel">{b.service_name_at_booking}</span>
                  </span>
                  <span className="shrink-0 font-display text-lg">{money(b.price_pence_at_booking)}</span>
                </button>
              ))}
            </div>
            {/* The number a barber actually cares about at the end of a shift. */}
            <p className="mt-4 flex justify-between border-t border-steel/20 pt-3 text-sm">
              <span className="text-steel">{bookings.length} booked</span>
              <span className="font-display text-lg">{money(takings)}</span>
            </p>
          </>
        )}
      </div>

      {selected && (
        <Modal title={selected.customer_name} onClose={() => setSelected(null)}>
          <dl className="space-y-2 text-sm">
            {[
              ['Time', fmt(selected.starts_at, 'HH:mm', tz)],
              ['Service', selected.service_name_at_booking],
              ['Price', money(selected.price_pence_at_booking)],
              ['Phone', selected.customer_phone ?? '—'],
              ['Email', selected.customer_email],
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
          {selected.customer_phone && (
            <a href={`tel:${selected.customer_phone}`} className="btn-ghost mt-4 w-full">
              Call {selected.customer_name.split(' ')[0]}
            </a>
          )}
          <div className="mt-3 flex gap-2">
            <button onClick={() => mark(selected, 'completed')} className="btn-primary flex-1 py-2 text-sm">Done</button>
            <button onClick={() => mark(selected, 'no_show')} className="btn-ghost py-2 text-sm">No-show</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
