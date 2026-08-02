import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api, Booking, Shop, Staff } from '../lib/api';
import { useOwnerAuth } from '../lib/auth';
import { money, dayjs, DAY_SHORT } from '../lib/format';
import { Spinner, Empty, Modal } from '../components/ui';

/**
 * Day view, one column per barber — the way a paper diary is laid out.
 * A month grid looks impressive in a demo and is useless at 9am on a
 * Saturday, which is when this screen actually gets opened.
 */
export default function BookingsCalendar() {
  const { token } = useOwnerAuth();
  const { shop } = useOutletContext<{ shop: Shop | null }>();
  const tz = shop?.timezone ?? 'Europe/London';

  const [day, setDay] = useState(() => dayjs().tz(tz));
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [selected, setSelected] = useState<Booking | null>(null);

  useEffect(() => {
    api<{ staff: Staff[] }>('/api/owner/staff', { token }).then((d) => setStaff(d.staff));
  }, [token]);

  const load = () => {
    setBookings(null);
    const from = day.startOf('day').toISOString();
    const to = day.endOf('day').toISOString();
    api<{ bookings: Booking[] }>(`/api/owner/bookings?from=${from}&to=${to}`, { token })
      .then((d) => setBookings(d.bookings));
  };
  useEffect(load, [day, token]);

  const setStatus = async (b: Booking, status: string) => {
    await api(`/api/owner/bookings/${b.id}`, { method: 'PATCH', token, body: { status } });
    setSelected(null);
    load();
  };

  const week = Array.from({ length: 7 }, (_, i) => day.startOf('week').add(i, 'day'));

  return (
    <div>
      <h1 className="font-display text-4xl">Diary</h1>

      <div className="mt-6 flex items-center gap-2">
        <button onClick={() => setDay(day.subtract(7, 'day'))} className="btn-ghost px-3 py-1.5 text-sm">←</button>
        <div className="grid flex-1 grid-cols-7 gap-1">
          {week.map((d) => {
            const active = d.isSame(day, 'day');
            return (
              <button key={d.toString()} onClick={() => setDay(d)}
                className={`border py-2 text-center ${active ? 'border-enamel bg-enamel text-chalk' : 'border-steel/25 bg-white hover:border-ink'}`}>
                <span className="label block">{DAY_SHORT[d.day()]}</span>
                <span className="mt-0.5 block font-display text-lg">{d.date()}</span>
              </button>
            );
          })}
        </div>
        <button onClick={() => setDay(day.add(7, 'day'))} className="btn-ghost px-3 py-1.5 text-sm">→</button>
      </div>

      <p className="mt-6 font-display text-2xl">{day.format('dddd D MMMM')}</p>

      <div className="mt-4">
        {!bookings ? <Spinner /> : bookings.length === 0 ? (
          <Empty title="Nothing in the diary for this day." />
        ) : (
          <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(${Math.max(staff.length, 1)}, minmax(160px, 1fr))` }}>
            {staff.map((s) => {
              const theirs = bookings
                .filter((b) => b.staff_id === s.id && b.status !== 'cancelled')
                .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
              return (
                <div key={s.id}>
                  <p className="label border-b border-steel/25 pb-2">{s.name}</p>
                  <div className="mt-2 space-y-1.5">
                    {theirs.length === 0 && <p className="py-3 text-sm text-steel">Free all day</p>}
                    {theirs.map((b) => (
                      <button key={b.id} onClick={() => setSelected(b)}
                        className={`card w-full p-2.5 text-left hover:border-enamel ${b.status === 'no_show' ? 'opacity-50' : ''}`}>
                        <span className="font-mono text-sm text-enamel">
                          {dayjs(b.starts_at).tz(tz).format('HH:mm')}
                        </span>
                        <span className="mt-0.5 block truncate font-medium">{b.customer_name}</span>
                        <span className="block truncate text-xs text-steel">{b.service_name_at_booking}</span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {selected && (
        <Modal title={selected.customer_name} onClose={() => setSelected(null)}>
          <dl className="space-y-2 text-sm">
            {[
              ['When', dayjs(selected.starts_at).tz(tz).format('dddd D MMM, HH:mm')],
              ['Barber', selected.staff_name ?? '—'],
              ['Service', selected.service_name_at_booking],
              ['Price', money(selected.price_pence_at_booking)],
              ['Email', selected.customer_email],
              ['Phone', selected.customer_phone ?? '—'],
              ['Status', selected.status],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between border-b border-steel/15 pb-2">
                <dt className="text-steel">{k}</dt>
                <dd className="text-right font-medium">{v}</dd>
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
