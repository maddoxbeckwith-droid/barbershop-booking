import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api, Booking, Staff } from '../lib/api';
import { useStaffAuth } from '../lib/auth';
import { money, dayjs } from '../lib/format';
import { Spinner, Empty, Modal } from '../components/ui';

/**
 * Built for a barber holding a phone between cuts: big times, one
 * column, today by default. Everything else is secondary.
 */
export default function StaffDiary() {
  const { token, clear } = useStaffAuth();
  const navigate = useNavigate();

  const [staff, setStaff] = useState<Staff[]>([]);
  const [me, setMe] = useState<string | null>(() => localStorage.getItem('bb_staff_id'));
  const [day, setDay] = useState(() => dayjs());
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [selected, setSelected] = useState<Booking | null>(null);

  useEffect(() => {
    if (!token) return;
    api<{ staff: Staff[] }>('/api/staff/barbers', { token })
      .then((d) => setStaff(d.staff))
      .catch(() => clear());
  }, [token]);

  const load = () => {
    if (!token || !me) return;
    setBookings(null);
    const from = day.startOf('day').toISOString();
    const to = day.endOf('day').toISOString();
    api<{ bookings: Booking[] }>(`/api/staff/diary?staffId=${me}&from=${from}&to=${to}`, { token })
      .then((d) => setBookings(d.bookings));
  };
  useEffect(load, [token, me, day]);

  const mark = async (b: Booking, status: string) => {
    await api(`/api/staff/bookings/${b.id}/status`, { method: 'PATCH', token, body: { status } });
    setSelected(null);
    load();
  };

  if (!token) return <Navigate to="/staff/login" replace />;

  // Pick which chair you are, once.
  if (!me) {
    return (
      <div className="mx-auto max-w-sm px-6 py-16">
        <h1 className="font-display text-3xl">Which one are you?</h1>
        <div className="mt-6 space-y-2">
          {staff.map((s) => (
            <button key={s.id}
              onClick={() => { localStorage.setItem('bb_staff_id', s.id); setMe(s.id); }}
              className="card flex w-full items-center gap-3 p-3 text-left hover:border-enamel">
              {s.photo_url
                ? <img src={s.photo_url} alt="" className="h-12 w-12 object-cover" />
                : <div className="flex h-12 w-12 items-center justify-center bg-enamel/10 font-display text-lg text-enamel/50">{s.name.charAt(0)}</div>}
              <span className="font-medium">{s.name}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const myName = staff.find((s) => s.id === me)?.name;
  const isToday = day.isSame(dayjs(), 'day');

  return (
    <div className="mx-auto min-h-screen max-w-lg px-5 py-8">
      <div className="flex items-baseline justify-between">
        <div>
          <p className="label">{myName}</p>
          <h1 className="font-display text-3xl">
            {isToday ? 'Today' : day.format('ddd D MMM')}
          </h1>
        </div>
        <button
          onClick={() => { localStorage.removeItem('bb_staff_id'); clear(); navigate('/staff/login'); }}
          className="text-sm text-steel underline underline-offset-4">
          Log out
        </button>
      </div>

      <div className="mt-4 flex items-center gap-2">
        <button onClick={() => setDay(day.subtract(1, 'day'))} className="btn-ghost px-3 py-1.5 text-sm">←</button>
        <button onClick={() => setDay(dayjs())} className="btn-ghost flex-1 py-1.5 text-sm">Today</button>
        <button onClick={() => setDay(day.add(1, 'day'))} className="btn-ghost px-3 py-1.5 text-sm">→</button>
      </div>

      <div className="mt-6">
        {!bookings ? <Spinner /> : bookings.length === 0 ? (
          <Empty title={isToday ? 'Nothing booked today.' : 'Nothing booked that day.'} />
        ) : (
          <div className="space-y-2">
            {bookings.map((b) => (
              <button key={b.id} onClick={() => setSelected(b)}
                className="card flex w-full items-center gap-4 p-4 text-left hover:border-enamel">
                <span className="font-mono text-lg text-enamel">
                  {dayjs(b.starts_at).format('HH:mm')}
                </span>
                <span className="flex-1">
                  <span className="block font-medium">{b.customer_name}</span>
                  <span className="block text-sm text-steel">{b.service_name_at_booking}</span>
                </span>
                <span className="font-display text-lg">{money(b.price_pence_at_booking)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {selected && (
        <Modal title={selected.customer_name} onClose={() => setSelected(null)}>
          <dl className="space-y-2 text-sm">
            {[
              ['Time', dayjs(selected.starts_at).format('HH:mm')],
              ['Service', selected.service_name_at_booking],
              ['Price', money(selected.price_pence_at_booking)],
              ['Phone', selected.customer_phone ?? '—'],
              ['Email', selected.customer_email],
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
          {selected.customer_phone && (
            <a href={`tel:${selected.customer_phone}`} className="btn-ghost mt-4 w-full">Call {selected.customer_name.split(' ')[0]}</a>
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
