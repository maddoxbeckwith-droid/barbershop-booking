import { useParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { Shop, Staff, Service, Hours, Faq, Photo, ReviewData } from '../lib/api';
import { money, prettyTime } from '../lib/format';
import Reviews from '../components/Reviews';
import { Spinner, ErrorNote, Empty } from '../components/ui';
import BookingFlow from './BookingFlow';
import BookingView from './BookingView';

export default function ShopSite() {
  const { slug } = useParams<{ slug: string }>();
  const [data, setData] = useState<{ shop: Shop & { about?: string; logo_url?: string }; staff: Staff[]; services: Service[]; hours: Hours[]; faqs: Faq[]; portfolio: Photo[]; reviews: ReviewData | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'site' | 'booking' | 'confirmation'>('site');
  const [bookingId, setBookingId] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    api(`/shop/${slug}`)
      .then(r => setData(r))
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [slug]);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorNote>{error || 'Shop not found'}</ErrorNote>;

  const { shop, staff, services, hours, faqs, portfolio, reviews } = data;

  if (view === 'booking') {
    return <BookingFlow slug={slug!} onBooked={(id) => { setBookingId(id); setView('confirmation'); }} />;
  }

  if (view === 'confirmation' && bookingId) {
    return <BookingView slug={slug!} token={bookingId} onDone={() => setView('site')} />;
  }

  return (
    <div>
      {/* HERO */}
      <div className="bg-ink text-chalk py-16">
        <div className="mx-auto max-w-5xl px-6">
          {shop.logo_url && <img src={shop.logo_url} alt={shop.shop_name} className="h-16 mb-4" />}
          <h1 className="font-display text-5xl mb-2">{shop.shop_name}</h1>
          <p className="text-brass">{shop.address_line1}, {shop.city} {shop.postcode}</p>
          <p className="mt-4 text-chalk/80 max-w-2xl">{shop.about || 'Professional barber services.'}</p>
          <button onClick={() => setView('booking')} className="btn-primary mt-6">Book Now</button>
        </div>
      </div>

      {/* STAFF */}
      {staff.length > 0 && (
        <section className="py-12 px-6">
          <div className="mx-auto max-w-5xl">
            <h2 className="font-display text-3xl mb-8">Our Barbers</h2>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {staff.map(s => (
                <div key={s.id} className="border border-steel/20 rounded p-4">
                  {s.photo_url && <img src={s.photo_url} alt={s.name} className="w-full h-48 object-cover rounded mb-3" />}
                  <h3 className="font-display text-lg">{s.name}</h3>
                  <p className="text-sm text-steel mt-1">Professional barber</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* PRICE LIST */}
      {services.length > 0 && (
        <section className="bg-chalk py-12 px-6">
          <div className="mx-auto max-w-5xl">
            <h2 className="font-display text-3xl mb-8">Services & Prices</h2>
            <div className="space-y-3">
              {services.map(s => (
                <div key={s.id} className="flex justify-between items-center">
                  <div>
                    <h3 className="font-medium">{s.name}</h3>
                    <p className="text-sm text-steel">{s.duration_minutes} minutes</p>
                  </div>
                  <p className="font-display text-lg text-brass">{money(s.price_pence)}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      <Reviews data={reviews} />

      {/* HOURS */}
      {hours.length > 0 && (
        <section className="py-12 px-6">
          <div className="mx-auto max-w-5xl">
            <h2 className="font-display text-3xl mb-8">Opening Hours</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {hours.map((h, i) => (
                <div key={i} className="flex justify-between border-b border-steel/20 pb-2">
                  <span className="font-medium">{['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][h.day_of_week]}</span>
                  <span className="text-steel">{h.is_closed ? 'Closed' : `${h.open_time} - ${h.close_time}`}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* FAQ */}
      {faqs.length > 0 && (
        <section className="bg-chalk py-12 px-6">
          <div className="mx-auto max-w-5xl">
            <h2 className="font-display text-3xl mb-8">FAQ</h2>
            <div className="space-y-4">
              {faqs.map(f => (
                <details key={f.id} className="border-l-2 border-brass pl-4">
                  <summary className="font-medium cursor-pointer">{f.question}</summary>
                  <p className="text-sm text-steel mt-2">{f.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* CTA */}
      <div className="bg-ink text-chalk py-12 text-center">
        <button onClick={() => setView('booking')} className="btn-primary">Book Your Cut Now</button>
      </div>
    </div>
  );
}
