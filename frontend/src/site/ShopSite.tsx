import { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api, assetUrl } from '../lib/api';
import type { ShopPayload, Service } from '../lib/api';
import { money, duration, prettyTime, hoursLabel, DAY_NAMES } from '../lib/format';
import ReviewsCarousel from '../components/ReviewsCarousel';
import { Spinner, ErrorNote } from '../components/ui';

/**
 * THE PUBLIC SHOP WEBSITE
 *
 * Design intent: this is the page a customer lands on from an Instagram
 * bio at 11pm. It has one job — get them to tap Book now — and it gets
 * roughly eight seconds to earn it.
 *
 * The structural choices, and why:
 *
 *  - HERO is a deep ink gradient, not a stock photo, when the owner
 *    hasn't uploaded one. A gradient with real type on it reads as
 *    designed; a generic barber stock image reads as a template. When
 *    the owner DOES upload a photo it sits under the same gradient as
 *    a scrim, so the headline is legible over anything they pick.
 *  - Shop name in brass, everything else cream. Exactly one brass CTA
 *    above the fold. Brass on more than one element per view and none
 *    of them read as the action.
 *  - SERVICES is a striped table on desktop and stacked cards below
 *    640px. A table squeezed onto a phone is the single most common
 *    way a small-business site looks broken.
 *  - BARBERS are circular headshots at a fixed size. Owners upload
 *    portrait, landscape and square photos; object-cover on a circle is
 *    the only treatment that makes all three look intentional together.
 *  - Sections alternate white / cream so a long scroll has rhythm.
 *
 * NEEDS TESTING: 375px, 768px and 1024px on every section. No
 * horizontal scroll at any width.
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
      .then(setData)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [slug]);

  useEffect(load, [load]);

  useEffect(() => {
    if (data?.shop?.shop_name) document.title = `${data.shop.shop_name} — Book online`;
  }, [data]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner label="Loading the shop" />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center px-6">
        <div className="w-full max-w-md">
          <ErrorNote onRetry={load}>{error || 'Shop not found'}</ErrorNote>
        </div>
      </div>
    );
  }

  const { shop, staff, services, hours, faqs, portfolio, reviews, customReviews } = data;
  const hero = assetUrl(shop.hero_image_url);
  const logo = assetUrl(shop.logo_url);
  const bookHref = `/shop/${slug}/book`;

  const addressLine = [shop.address_line1, shop.address_line2, shop.city, shop.postcode]
    .filter(Boolean)
    .join(', ');

  const todayHours = hours.find((h) => h.day_of_week === new Date().getDay());
  const openNow = todayHours && !todayHours.is_closed;

  return (
    <div className="min-h-screen bg-white">
      {/* ================= HERO ================= */}
      <header className="relative isolate overflow-hidden">
        {/* Layer 1: the gradient. Always present, so type is legible
            whether or not there is a photo behind it. */}
        <div className="absolute inset-0 -z-20 bg-gradient-to-br from-ink-600 via-ink to-ink-900" />

        {/* Layer 2: the owner's photo, if they uploaded one. */}
        {hero && (
          <>
            <img
              src={hero}
              alt=""
              className="absolute inset-0 -z-10 h-full w-full object-cover opacity-40"
            />
            <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ink-900 via-ink/70 to-ink/40" />
          </>
        )}

        {/* Layer 3: a soft brass glow, top-right. Stops a flat gradient
            reading as a coloured rectangle. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 -z-10 h-96 w-96 rounded-full bg-brass/10 blur-3xl"
        />

        <div className="container-page px-6 py-20 text-center sm:py-28 lg:py-32 lg:text-left">
          <div className="animate-fade-up">
            {logo && (
              <img
                src={logo}
                alt={shop.shop_name}
                className="mx-auto mb-8 h-16 w-auto object-contain sm:h-20 lg:mx-0"
              />
            )}

            {/* Open/closed is the first thing a visitor wants at 11pm. */}
            <p className="flex items-center justify-center gap-2 lg:justify-start">
              <span className={`h-2 w-2 rounded-full ${openNow ? 'bg-success' : 'bg-steel-light'}`} />
              <span className="label text-cream/60">
                {openNow
                  ? `Open today ${prettyTime(todayHours!.open_time)} – ${prettyTime(todayHours!.close_time)}`
                  : 'Closed today'}
              </span>
            </p>

            <h1 className="mt-4 text-brass">{shop.shop_name}</h1>

            {shop.about_text && (
              <p className="mx-auto mt-6 max-w-xl text-[17px] leading-relaxed text-cream/80 lg:mx-0">
                {shop.about_text}
              </p>
            )}

            {/* Full-width button on mobile, natural width from sm up. */}
            <div className="mt-10 flex flex-col gap-3 sm:flex-row sm:justify-center lg:justify-start">
              <Link to={bookHref} className="btn-primary w-full sm:w-auto sm:px-10">
                Book now
              </Link>
              {shop.phone && (
                <a
                  href={`tel:${shop.phone}`}
                  className="btn-ghost w-full border-cream/25 bg-transparent text-cream hover:border-cream hover:bg-cream/10 sm:w-auto"
                >
                  Call the shop
                </a>
              )}
            </div>

            {/* Address and phone: present, deliberately quiet. */}
            {(addressLine || shop.phone) && (
              <p className="mt-8 text-[13px] leading-relaxed text-cream/50">
                {addressLine}
                {addressLine && shop.phone && <span className="mx-2 text-cream/25">·</span>}
                {shop.phone && <span className="font-mono">{shop.phone}</span>}
              </p>
            )}
          </div>
        </div>
      </header>

      {/* ================= BARBERS ================= */}
      {staff.length > 0 && (
        <section className="section bg-white">
          <div className="container-page">
            <div className="section-head">
              <div>
                <p className="eyebrow">The team</p>
                <h2 className="h-section mt-1">Our barbers</h2>
              </div>
              <p className="hidden text-sm text-steel sm:block">
                Pick your barber, or let us choose.
              </p>
            </div>

            {/* 1 / 2 / 3 columns. */}
            <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {staff.map((s) => {
                const photo = assetUrl(s.photo_url);
                return (
                  <Link
                    key={s.id}
                    to={`${bookHref}?staff=${s.id}`}
                    className="card-interactive group flex flex-col items-center p-6 text-center"
                  >
                    {photo ? (
                      <img
                        src={photo}
                        alt={s.name}
                        loading="lazy"
                        className="avatar h-28 w-28 ring-2 ring-brass/20 transition-all duration-200 group-hover:ring-4 group-hover:ring-brass/40"
                      />
                    ) : (
                      <span className="avatar flex h-28 w-28 items-center justify-center bg-ink/5 font-display text-4xl text-ink/30 ring-2 ring-brass/20 transition-all duration-200 group-hover:ring-4 group-hover:ring-brass/40">
                        {s.name.charAt(0)}
                      </span>
                    )}

                    <h3 className="mt-5">{s.name}</h3>

                    {s.bio && (
                      <p className="clamp-4 mt-2 text-[15px] leading-relaxed text-steel">{s.bio}</p>
                    )}

                    <span className="mt-5 text-sm font-medium text-brass-dark transition-colors group-hover:text-brass">
                      Book with {s.name.split(' ')[0]} →
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* ================= SERVICES ================= */}
      {services.length > 0 && <ServicesSection services={services} bookHref={bookHref} />}

      {/* ================= GALLERY ================= */}
      {portfolio.length > 0 && (
        <section className="section bg-white">
          <div className="container-page">
            <div className="section-head">
              <div>
                <p className="eyebrow">Gallery</p>
                <h2 className="h-section mt-1">Recent work</h2>
              </div>
            </div>
            <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {portfolio.map((p) => (
                <figure key={p.id} className="group relative overflow-hidden rounded-lg shadow-card">
                  <img
                    src={assetUrl(p.photo_url)}
                    alt={p.caption ?? ''}
                    loading="lazy"
                    className="aspect-square w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  {p.caption && (
                    <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink-900/90 to-transparent px-3 pb-2 pt-8 text-[13px] text-cream opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                      {p.caption}
                    </figcaption>
                  )}
                </figure>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ================= REVIEWS ================= */}
      {/* Owner-written first, Google second, nothing at all third. */}
      <ReviewsCarousel custom={customReviews} google={reviews} shopName={shop.shop_name} />

      {/* ================= HOURS ================= */}
      {hours.length > 0 && (
        <section className="section bg-cream">
          <div className="container-page">
            <div className="grid gap-10 lg:grid-cols-[1fr_1.2fr]">
              <div>
                <p className="eyebrow">Visit</p>
                <h2 className="h-section mt-1">Opening hours</h2>
                {addressLine && (
                  <p className="lede mt-4">{addressLine}</p>
                )}
                {shop.phone && (
                  <p className="mt-3">
                    <a href={`tel:${shop.phone}`} className="link font-mono text-ink">{shop.phone}</a>
                  </p>
                )}
                <Link to={bookHref} className="btn-ink mt-8 w-full sm:w-auto">
                  Book an appointment
                </Link>
              </div>

              <div className="card overflow-hidden">
                <table className="table-striped w-full text-left">
                  <tbody>
                    {/* Monday first — nobody reads a week starting Sunday. */}
                    {[1, 2, 3, 4, 5, 6, 0].map((dow) => {
                      const h = hours.find((x) => x.day_of_week === dow);
                      const closed = !h || h.is_closed;
                      const isToday = dow === new Date().getDay();
                      return (
                        <tr key={dow} className={isToday ? 'font-medium' : ''}>
                          <th scope="row" className="px-5 py-3.5 font-normal">
                            <span className={isToday ? 'font-medium text-ink' : 'text-ink'}>
                              {DAY_NAMES[dow]}
                            </span>
                            {isToday && <span className="badge-brass ml-2 text-[11px]">Today</span>}
                          </th>
                          <td className={`px-5 py-3.5 text-right font-mono text-[15px] ${closed ? 'text-steel-light' : 'text-brass-dark'}`}>
                            {h ? hoursLabel(h) : 'Closed'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ================= FAQ ================= */}
      {faqs.length > 0 && (
        <section className="section bg-white">
          <div className="container-page max-w-3xl">
            <div className="section-head">
              <div>
                <p className="eyebrow">Questions</p>
                <h2 className="h-section mt-1">Good to know</h2>
              </div>
            </div>
            <div className="mt-8 space-y-3">
              {faqs.map((f, i) => (
                <details key={f.id ?? i} className="card group overflow-hidden">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-medium transition-colors hover:bg-cream-light">
                    {f.question}
                    <span className="shrink-0 text-brass transition-transform duration-200 group-open:rotate-45" aria-hidden="true">
                      +
                    </span>
                  </summary>
                  <p className="border-t border-steel/10 px-5 py-4 leading-relaxed text-steel">
                    {f.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ================= CTA + FOOTER ================= */}
      <footer className="bg-ink text-cream">
        <div className="container-page border-b border-cream/10 px-6 py-16 text-center">
          <h2 className="text-brass">Ready for a cut?</h2>
          <p className="mx-auto mt-3 max-w-md text-cream/70">
            Book online in under a minute. No account, no deposit.
          </p>
          <Link to={bookHref} className="btn-primary mt-8 w-full sm:w-auto sm:px-12">
            Book now
          </Link>
        </div>

        <div className="container-page px-6 py-12">
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="label text-brass">Where</p>
              <p className="mt-3 text-sm leading-relaxed text-cream/70">
                {addressLine || 'Address coming soon'}
              </p>
            </div>

            <div>
              <p className="label text-brass">Contact</p>
              {shop.phone && (
                <p className="mt-3 text-sm">
                  <a href={`tel:${shop.phone}`} className="font-mono text-cream/70 hover:text-cream">
                    {shop.phone}
                  </a>
                </p>
              )}
              {shop.public_email && (
                <p className="mt-1.5 text-sm">
                  <a href={`mailto:${shop.public_email}`} className="break-all text-cream/70 hover:text-cream">
                    {shop.public_email}
                  </a>
                </p>
              )}
              {!shop.phone && !shop.public_email && (
                <p className="mt-3 text-sm text-cream/40">—</p>
              )}
            </div>

            <div>
              <p className="label text-brass">Hours</p>
              <ul className="mt-3 space-y-1 text-sm text-cream/70">
                {[1, 2, 3, 4, 5, 6, 0].map((dow) => {
                  const h = hours.find((x) => x.day_of_week === dow);
                  return (
                    <li key={dow} className="flex justify-between gap-4">
                      <span>{DAY_NAMES[dow].slice(0, 3)}</span>
                      <span className="font-mono text-[13px]">{h ? hoursLabel(h) : 'Closed'}</span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div>
              <p className="label text-brass">Follow</p>
              {shop.instagram_url ? (
                <p className="mt-3">
                  <a
                    href={shop.instagram_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm text-cream/70 hover:text-cream"
                  >
                    Instagram ↗
                  </a>
                </p>
              ) : (
                <p className="mt-3 text-sm text-cream/40">—</p>
              )}
              <Link to={bookHref} className="btn-ghost mt-5 w-full border-cream/25 bg-transparent text-cream hover:border-cream hover:bg-cream/10">
                Book now
              </Link>
            </div>
          </div>

          <p className="mt-12 border-t border-cream/10 pt-6 text-center text-[13px] text-cream/40">
            © {new Date().getFullYear()} {shop.shop_name}. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}

/**
 * SERVICES — table above 640px, cards below.
 *
 * Rendering both and toggling with `hidden sm:block` duplicates the
 * markup, but the alternative is a table that either scrolls sideways
 * or squashes the price into two lines on a phone. Neither of those
 * looks like a business worth booking with.
 */
function ServicesSection({ services, bookHref }: { services: Service[]; bookHref: string }) {
  return (
    <section className="section bg-cream">
      <div className="container-page">
        <div className="section-head">
          <div>
            <p className="eyebrow">Price list</p>
            <h2 className="h-section mt-1">Services &amp; prices</h2>
          </div>
          <Link to={bookHref} className="link hidden text-sm sm:block">
            Book any of these →
          </Link>
        </div>

        {/* ---- desktop / tablet: striped table ---- */}
        <div className="card mt-10 hidden overflow-hidden sm:block">
          <table className="table-striped w-full text-left">
            <thead>
              <tr className="border-b border-steel/15 bg-white">
                <th scope="col" className="label px-6 py-3">Service</th>
                <th scope="col" className="label px-6 py-3 text-right">Duration</th>
                <th scope="col" className="label px-6 py-3 text-right">Price</th>
              </tr>
            </thead>
            <tbody>
              {services.map((s) => (
                <tr key={s.id}>
                  <th scope="row" className="px-6 py-4 text-left font-normal">
                    <span className="block font-medium text-ink">{s.name}</span>
                    {s.description && (
                      <span className="mt-0.5 block text-[15px] text-steel">{s.description}</span>
                    )}
                  </th>
                  <td className="whitespace-nowrap px-6 py-4 text-right font-mono text-[15px] text-steel">
                    {duration(s.duration_minutes)}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-right font-display text-xl text-brass-dark">
                    {money(s.price_pence)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* ---- mobile: one card per service ---- */}
        <div className="mt-8 space-y-3 sm:hidden">
          {services.map((s) => (
            <div key={s.id} className="card p-4">
              <div className="flex items-start justify-between gap-4">
                <h3 className="text-[17px] font-medium">{s.name}</h3>
                <span className="shrink-0 font-display text-xl text-brass-dark">
                  {money(s.price_pence)}
                </span>
              </div>
              {s.description && (
                <p className="mt-1 text-[15px] leading-relaxed text-steel">{s.description}</p>
              )}
              <p className="mt-2 font-mono text-[13px] text-steel-light">
                {duration(s.duration_minutes)}
              </p>
            </div>
          ))}
        </div>

        <Link to={bookHref} className="btn-primary mt-8 w-full sm:hidden">
          Book an appointment
        </Link>
      </div>
    </section>
  );
}
