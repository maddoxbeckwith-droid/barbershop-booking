import { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api, assetUrl } from '../lib/api';
import type { ShopPayload } from '../lib/api';
import { money, duration, prettyTime, hoursLabel, DAY_NAMES } from '../lib/format';
import Reviews from '../components/Reviews';
import { Spinner, ErrorNote } from '../components/ui';

/**
 * THE PUBLIC WEBSITE.
 *
 * Four bugs lived in this file:
 *
 * 1. It called api(`/shop/${slug}`) — no `/api` prefix — so every load
 *    hit the server's catch-all and returned 404 "Not found". THIS was
 *    the "GET /shop/:slug returns 404" report. The backend was fine.
 *    (api() now normalises the prefix, so it cannot recur.)
 * 2. It rendered `shop.about`. The API sends `about_text`. The about
 *    paragraph therefore always fell back to the placeholder.
 * 3. It imported `ReviewData` from lib/api where it did not exist, and
 *    imported `prettyTime`/`Empty` without using them — `npm run build`
 *    failed on all three even though `npm run dev` looked fine.
 * 4. "Book Now" flipped local state and rendered <BookingFlow slug=…
 *    onBooked=… />, props that component does not take. Booking is now
 *    a real route: /shop/:slug/book.
 *
 * NEEDS TESTING: load /shop/<slug> and confirm hero, barbers, prices,
 * gallery, reviews, hours, FAQ and footer all render with real data.
 */
export default function ShopSite() {
  const { slug } = useParams<{ slug: string }>();
  const [data, setData] = useState<ShopPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    api<ShopPayload>(`/api/shop/${slug}`)
      .then((r) => setData(r))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [slug]);

  useEffect(load, [load]);

  // Tab title is free marketing and free orientation.
  useEffect(() => {
    if (data?.shop?.shop_name) document.title = data.shop.shop_name;
  }, [data]);

  if (loading) return <div className="mx-auto max-w-lg p-8"><Spinner label="Loading the shop" /></div>;
  if (error || !data) {
    return (
      <div className="mx-auto max-w-lg p-8">
        <ErrorNote onRetry={load}>{error || 'Shop not found'}</ErrorNote>
      </div>
    );
  }

  const { shop, staff, services, hours, faqs, portfolio, reviews } = data;
  const hero = assetUrl(shop.hero_image_url);
  const logo = assetUrl(shop.logo_url);
  const bookHref = `/shop/${slug}/book`;

  const addressLine = [shop.address_line1, shop.address_line2, shop.city, shop.postcode]
    .filter(Boolean)
    .join(', ');

  return (
    <div className="bg-white">
      {/* ------------------------------ HERO ------------------------------ */}
      <header className="relative overflow-hidden bg-ink text-chalk">
        {hero && (
          <>
            <img src={hero} alt="" className="absolute inset-0 h-full w-full object-cover" />
            {/* Scrim keeps the headline legible over any photo. */}
            <div className="absolute inset-0 bg-ink/70" />
          </>
        )}
        <div className="relative mx-auto max-w-5xl px-6 py-16 sm:py-24">
          {logo && (
            <img
              src={logo}
              alt={shop.shop_name}
              className="mb-6 h-16 w-auto object-contain sm:h-20"
            />
          )}
          <h1 className="font-display text-4xl leading-tight sm:text-6xl">{shop.shop_name}</h1>
          {addressLine && <p className="mt-3 text-brass">{addressLine}</p>}
          {shop.about_text && (
            <p className="mt-5 max-w-2xl text-chalk/80">{shop.about_text}</p>
          )}

          <div className="mt-8 flex flex-wrap gap-3">
            <Link to={bookHref} className="btn-primary">Book now</Link>
            {shop.phone && (
              <a href={`tel:${shop.phone}`} className="btn-ghost border-chalk/40 text-chalk hover:border-chalk">
                Call {shop.phone}
              </a>
            )}
          </div>
        </div>
      </header>

      {/* ----------------------------- BARBERS ---------------------------- */}
      {staff.length > 0 && (
        <section className="px-6 py-12 sm:py-16">
          <div className="mx-auto max-w-5xl">
            <h2 className="font-display text-3xl">Our barbers</h2>
            <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {staff.map((s) => {
                const photo = assetUrl(s.photo_url);
                return (
                  <article key={s.id} className="card overflow-hidden">
                    {photo ? (
                      <img src={photo} alt={s.name} className="h-56 w-full object-cover" />
                    ) : (
                      <div className="flex h-56 w-full items-center justify-center bg-enamel/10 font-display text-5xl text-enamel/40">
                        {s.name.charAt(0)}
                      </div>
                    )}
                    <div className="p-4">
                      <h3 className="font-display text-xl">{s.name}</h3>
                      {/* FIXED: this used to print the hardcoded string
                          "Professional barber" for every barber, ignoring
                          the bio the owner had typed in. */}
                      {s.bio && <p className="mt-1 text-sm leading-relaxed text-steel">{s.bio}</p>}
                      <Link
                        to={`${bookHref}?staff=${s.id}`}
                        className="mt-3 inline-block text-sm underline underline-offset-4"
                      >
                        Book with {s.name.split(' ')[0]}
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* ---------------------------- PRICE LIST -------------------------- */}
      {services.length > 0 && (
        <section className="bg-chalk px-6 py-12 sm:py-16">
          <div className="mx-auto max-w-5xl">
            <h2 className="font-display text-3xl">Services &amp; prices</h2>
            <ul className="mt-8 divide-y divide-steel/20">
              {services.map((s) => (
                <li key={s.id} className="flex items-start justify-between gap-4 py-4">
                  <div>
                    <h3 className="font-medium">{s.name}</h3>
                    {s.description && <p className="mt-0.5 text-sm text-steel">{s.description}</p>}
                    <p className="mt-0.5 font-mono text-xs text-steel">
                      {duration(s.duration_minutes)}
                    </p>
                  </div>
                  <p className="shrink-0 font-display text-xl text-ink">{money(s.price_pence)}</p>
                </li>
              ))}
            </ul>
            <Link to={bookHref} className="btn-primary mt-8">Book an appointment</Link>
          </div>
        </section>
      )}

      {/* ----------------------------- GALLERY ---------------------------- */}
      {portfolio.length > 0 && (
        <section className="px-6 py-12 sm:py-16">
          <div className="mx-auto max-w-5xl">
            <h2 className="font-display text-3xl">Recent work</h2>
            <div className="mt-8 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {portfolio.map((p) => (
                <figure key={p.id} className="group relative overflow-hidden">
                  <img
                    src={assetUrl(p.photo_url)}
                    alt={p.caption ?? ''}
                    loading="lazy"
                    className="aspect-square w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  {p.caption && (
                    <figcaption className="absolute inset-x-0 bottom-0 bg-ink/70 px-2 py-1 text-xs text-chalk">
                      {p.caption}
                    </figcaption>
                  )}
                </figure>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ----------------------------- REVIEWS ---------------------------- */}
      <Reviews data={reviews} />

      {/* ------------------------------ HOURS ----------------------------- */}
      {hours.length > 0 && (
        <section className="px-6 py-12 sm:py-16">
          <div className="mx-auto max-w-5xl">
            <h2 className="font-display text-3xl">Opening hours</h2>
            <div className="mt-8 grid gap-x-10 gap-y-1 sm:grid-cols-2">
              {/* Monday first — nobody reads a week starting on Sunday.
                  FIXED: times were printed raw as "09:00:00". */}
              {[1, 2, 3, 4, 5, 6, 0].map((dow) => {
                const h = hours.find((x) => x.day_of_week === dow);
                return (
                  <div key={dow} className="flex justify-between border-b border-steel/15 py-2.5">
                    <span className="font-medium">{DAY_NAMES[dow]}</span>
                    <span className="text-steel">
                      {h ? hoursLabel(h) : 'Closed'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* ------------------------------- FAQ ------------------------------ */}
      {faqs.length > 0 && (
        <section className="bg-chalk px-6 py-12 sm:py-16">
          <div className="mx-auto max-w-5xl">
            <h2 className="font-display text-3xl">Good to know</h2>
            <div className="mt-8 space-y-3">
              {/* FIXED: keyed on f.id, which the API never returned. It
                  does now, and the index is a fallback either way. */}
              {faqs.map((f, i) => (
                <details key={f.id ?? i} className="border-l-2 border-brass bg-white p-4">
                  <summary className="cursor-pointer font-medium">{f.question}</summary>
                  <p className="mt-2 text-sm leading-relaxed text-steel">{f.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ------------------------------ FOOTER ---------------------------- */}
      <footer className="bg-ink px-6 py-12 text-chalk">
        <div className="mx-auto grid max-w-5xl gap-8 sm:grid-cols-2">
          <div>
            <h2 className="font-display text-3xl">Ready for a cut?</h2>
            <Link to={bookHref} className="btn-brass mt-4">Book your cut now</Link>
          </div>
          <div className="text-sm text-chalk/70">
            <p className="font-display text-xl text-chalk">{shop.shop_name}</p>
            {addressLine && <p className="mt-2">{addressLine}</p>}
            {shop.phone && (
              <p className="mt-1">
                <a href={`tel:${shop.phone}`} className="font-mono underline underline-offset-4">
                  {shop.phone}
                </a>
              </p>
            )}
            {shop.public_email && (
              <p className="mt-1">
                <a href={`mailto:${shop.public_email}`} className="underline underline-offset-4">
                  {shop.public_email}
                </a>
              </p>
            )}
            {shop.instagram_url && (
              <p className="mt-3">
                <a href={shop.instagram_url} target="_blank" rel="noreferrer"
                  className="underline underline-offset-4">
                  Instagram ↗
                </a>
              </p>
            )}
            {/* Today's hours at the bottom answers the most common
                question a visitor has on a phone at 5pm. */}
            {hours.length > 0 && (
              <p className="mt-4 text-xs text-chalk/50">
                Today: {(() => {
                  const h = hours.find((x) => x.day_of_week === new Date().getDay());
                  if (!h || h.is_closed) return 'Closed';
                  return `${prettyTime(h.open_time)} – ${prettyTime(h.close_time)}`;
                })()}
              </p>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
