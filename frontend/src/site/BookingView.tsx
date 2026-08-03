import { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../lib/api';
import { money, fmt } from '../lib/format';
import { Spinner, ErrorNote } from '../components/ui';

type Detail = {
  id: string; customer_name: string; starts_at: string; status: string;
  service_name_at_booking: string; price_pence_at_booking: number;
  staff_name: string; shop_name: string; timezone?: string;
  address_line1: string | null; city?: string | null; postcode?: string | null;
  phone: string | null;
};

/**
 * The customer's confirmation page, and the target of the cancel link
 * in the confirmation email.
 *
 * Fixed here:
 *  - Times were formatted with the browser's timezone. A customer
 *    checking their booking abroad saw the wrong hour. Now formatted in
 *    the shop's timezone, which the API returns alongside the booking.
 *  - A failed cancel left `error` set forever, replacing the whole page
 *    with an error note and hiding the booking. Errors are now shown
 *    inline and the booking stays on screen.
 *
 * NEEDS TESTING: open the URL from the confirmation email, cancel the
 * booking, confirm the slot reappears in the booking flow afterwards.
 */
export default function BookingView() {
  const { slug, token } = useParams<{ slug: string; token: string }>();
  const [b, setB] = useState<Detail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  const load = useCallback(() => {
    setLoadError(null);
    return api<{ booking: Detail }>(`/api/shop/${slug}/bookings/${token}`)
      .then((d) => setB(d.booking))
      .catch((e: Error) => setLoadError(e.message));
  }, [slug, token]);

  useEffect(() => { load(); }, [load]);

  const cancel = async () => {
    setCancelling(true);
    setActionError(null);
    try {
      await api(`/api/shop/${slug}/bookings/${token}/cancel`, { method: 'POST' });
      await load();
      setConfirmingCancel(false);
    } catch (e) {
      setActionError((e as Error).message);
    }
    setCancelling(false);
  };

  if (loadError && !b) {
    return <div className="mx-auto max-w-lg p-8"><ErrorNote onRetry={load}>{loadError}</ErrorNote></div>;
  }
  if (!b) return <div className="mx-auto max-w-lg p-8"><Spinner /></div>;

  const cancelled = b.status === 'cancelled';
  const tz = b.timezone || 'Europe/London';
  const where = [b.address_line1, b.city, b.postcode].filter(Boolean).join(', ');

  return (
    <div className="mx-auto max-w-lg px-6 py-12 sm:py-16">
      <div className={`border-l-2 ${cancelled ? 'border-steel' : 'border-brass'} bg-white p-6`}>
        <p className="label">{cancelled ? 'Cancelled' : 'Confirmed'}</p>
        <h1 className="mt-2 font-display text-3xl sm:text-4xl">
          {cancelled ? 'Booking cancelled' : "You're booked in"}
        </h1>

        <dl className="mt-8">
          {[
            ['When', fmt(b.starts_at, 'dddd D MMMM, HH:mm', tz)],
            ['Barber', b.staff_name],
            ['Service', b.service_name_at_booking],
            ['Price', money(b.price_pence_at_booking)],
            ['Where', where ? `${b.shop_name}, ${where}` : b.shop_name],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 border-b border-steel/15 py-3">
              <dt className="shrink-0 text-steel">{k}</dt>
              <dd className={`text-right font-medium ${cancelled ? 'line-through opacity-50' : ''}`}>{v}</dd>
            </div>
          ))}
        </dl>

        {actionError && <div className="mt-4"><ErrorNote>{actionError}</ErrorNote></div>}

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
                <div className="mt-3 flex flex-wrap gap-2">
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
          Need to change something? Call{' '}
          <a href={`tel:${b.phone}`} className="font-mono text-enamel underline underline-offset-4">{b.phone}</a>
        </p>
      )}

      <p className="mt-8 text-center">
        <Link to={`/shop/${slug}`} className="text-sm text-steel underline underline-offset-4">
          ← Back to {b.shop_name}
        </Link>
      </p>
    </div>
  );
}
