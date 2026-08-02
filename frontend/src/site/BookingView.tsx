import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../lib/api';
import { money, dayjs } from '../lib/format';
import { Spinner, ErrorNote } from '../components/ui';

type Detail = {
  id: string; customer_name: string; starts_at: string; status: string;
  service_name_at_booking: string; price_pence_at_booking: number;
  staff_name: string; shop_name: string; address_line1: string | null; phone: string | null;
};

export default function BookingView() {
  const { slug, token } = useParams<{ slug: string; token: string }>();
  const [b, setB] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  const load = () =>
    api<{ booking: Detail }>(`/api/shop/${slug}/bookings/${token}`)
      .then((d) => setB(d.booking))
      .catch((e) => setError(e.message));

  useEffect(() => { load(); }, [slug, token]);

  const cancel = async () => {
    setCancelling(true);
    try {
      await api(`/api/shop/${slug}/bookings/${token}/cancel`, { method: 'POST' });
      await load();
      setConfirmingCancel(false);
    } catch (e) {
      setError((e as Error).message);
    }
    setCancelling(false);
  };

  if (error) return <div className="mx-auto max-w-lg p-8"><ErrorNote onRetry={load}>{error}</ErrorNote></div>;
  if (!b) return <div className="mx-auto max-w-lg p-8"><Spinner /></div>;

  const cancelled = b.status === 'cancelled';

  return (
    <div className="mx-auto max-w-lg px-6 py-16">
      <div className={`border-l-2 ${cancelled ? 'border-steel' : 'border-brass'} bg-white p-6`}>
        <p className="label">{cancelled ? 'Cancelled' : 'Confirmed'}</p>
        <h1 className="mt-2 font-display text-4xl">
          {cancelled ? 'Booking cancelled' : "You're booked in"}
        </h1>

        <dl className="mt-8">
          {[
            ['When', dayjs(b.starts_at).format('dddd D MMMM, HH:mm')],
            ['Barber', b.staff_name],
            ['Service', b.service_name_at_booking],
            ['Price', money(b.price_pence_at_booking)],
            ['Where', b.shop_name],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between border-b border-steel/15 py-3">
              <dt className="text-steel">{k}</dt>
              <dd className={`text-right font-medium ${cancelled ? 'line-through opacity-50' : ''}`}>{v}</dd>
            </div>
          ))}
        </dl>

        {!cancelled && (
          <>
            <p className="mt-6 text-sm text-steel">
              A confirmation is on its way to your email.
            </p>
            {!confirmingCancel ? (
              <button onClick={() => setConfirmingCancel(true)} className="mt-4 text-sm underline underline-offset-4">
                Cancel this booking
              </button>
            ) : (
              <div className="mt-4 border border-steel/30 p-4">
                <p className="text-sm">Cancel this booking? The slot goes back on sale straight away.</p>
                <div className="mt-3 flex gap-2">
                  <button onClick={cancel} disabled={cancelling} className="btn-primary py-2 text-sm">
                    {cancelling ? 'Cancelling…' : 'Yes, cancel it'}
                  </button>
                  <button onClick={() => setConfirmingCancel(false)} className="btn-ghost py-2 text-sm">
                    Keep it
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {cancelled && (
          <Link to={`/shop/${slug}/book`} className="btn-primary mt-6 w-full">
            Book another time
          </Link>
        )}
      </div>

      {b.phone && (
        <p className="mt-6 text-center text-sm text-steel">
          Need to change something? Call <a href={`tel:${b.phone}`} className="font-mono text-enamel">{b.phone}</a>
        </p>
      )}
    </div>
  );
}
