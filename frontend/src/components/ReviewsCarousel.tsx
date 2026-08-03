import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { assetUrl } from '../lib/api';
import type { CustomReview, ReviewData, CarouselReview } from '../lib/api';
import { dayjs } from '../lib/format';

/**
 * REVIEWS CAROUSEL
 *
 * Source priority, per the brief:
 *   1. owner-written reviews (custom_reviews)
 *   2. Google reviews, if a Place ID and key are configured
 *   3. nothing — the section removes itself entirely
 *
 * Built on CSS scroll-snap rather than a carousel library. Swipe on
 * touch, trackpad scroll, keyboard arrows and screen-reader order all
 * work for free, and it costs ~40 lines instead of a 30KB dependency
 * that fights React's render cycle.
 *
 * Behaviour worth knowing about:
 *  - auto-rotates every 5s, and STOPS on hover, focus, or as soon as
 *    the visitor scrolls it themselves. A carousel that yanks the card
 *    away mid-sentence is worse than no carousel.
 *  - respects prefers-reduced-motion: no auto-rotation at all.
 *  - one card on mobile, two on tablet, three on desktop, and the dots
 *    track pages rather than cards so they stay honest at every width.
 *
 * NEEDS TESTING: add 3 reviews in the dashboard, confirm auto-rotation,
 * dot clicks, swipe on a phone, and that hovering pauses it.
 */

const ROTATE_MS = 5000;

function Stars({ n, className = '' }: { n: number | null; className?: string }) {
  const filled = Math.max(0, Math.min(5, Math.round(n ?? 0)));
  return (
    <span className={`text-brass ${className}`} aria-label={`${filled} out of 5 stars`}>
      <span aria-hidden="true">{'★★★★★'.slice(0, filled)}</span>
      <span aria-hidden="true" className="text-brass/25">{'★★★★★'.slice(filled)}</span>
    </span>
  );
}

type Props = {
  custom?: CustomReview[];
  google?: ReviewData | null;
  shopName?: string;
};

export default function ReviewsCarousel({ custom, google, shopName }: Props) {
  // ---- normalise both sources into one shape ----
  const { items, source, googleMeta } = useMemo(() => {
    const owner = (custom ?? []).filter((r) => r && r.text);
    if (owner.length > 0) {
      return {
        source: 'owner' as const,
        googleMeta: null,
        items: owner.map<CarouselReview>((r) => ({
          key: r.id,
          author: r.author,
          rating: r.rating,
          text: r.text,
          photo: assetUrl(r.photo_url) ?? null,
          when: r.reviewed_on ? dayjs(r.reviewed_on).format('MMMM YYYY') : '',
        })),
      };
    }
    const g = google?.reviews ?? [];
    if (g.length > 0) {
      return {
        source: 'google' as const,
        googleMeta: google ?? null,
        items: g.map<CarouselReview>((r, i) => ({
          key: `g-${i}`,
          author: r.author,
          rating: r.rating,
          text: r.text,
          photo: r.photo,
          when: r.when,
        })),
      };
    }
    return { source: 'none' as const, googleMeta: null, items: [] as CarouselReview[] };
  }, [custom, google]);

  const trackRef = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const [paused, setPaused] = useState(false);
  const [perPage, setPerPage] = useState(1);

  // How many cards are visible at once. Read from the DOM rather than
  // matchMedia so it can never disagree with the CSS.
  useEffect(() => {
    const measure = () => {
      const el = trackRef.current;
      if (!el || !el.firstElementChild) return;
      const cardWidth = (el.firstElementChild as HTMLElement).offsetWidth;
      if (cardWidth > 0) setPerPage(Math.max(1, Math.round(el.clientWidth / cardWidth)));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [items.length]);

  const pages = Math.max(1, Math.ceil(items.length / perPage));

  const goTo = useCallback((p: number) => {
    const el = trackRef.current;
    if (!el) return;
    const target = ((p % pages) + pages) % pages;   // wrap both directions
    el.scrollTo({ left: target * el.clientWidth, behavior: 'smooth' });
    setPage(target);
  }, [pages]);

  // ---- auto-rotate ----
  useEffect(() => {
    if (paused || pages <= 1) return;
    // A visitor who has asked for reduced motion should not have the
    // page moving underneath them at all.
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const id = setInterval(() => goTo(page + 1), ROTATE_MS);
    return () => clearInterval(id);
  }, [page, pages, paused, goTo]);

  // Keep the dots honest when the visitor swipes or scrolls themselves.
  const onScroll = () => {
    const el = trackRef.current;
    if (!el || el.clientWidth === 0) return;
    setPage(Math.round(el.scrollLeft / el.clientWidth));
  };

  // Rule 3: nothing to show, no empty section.
  if (source === 'none') return null;

  return (
    <section
      className="bg-white section border-y border-steel/15"
      aria-roledescription="carousel"
      aria-label={shopName ? `Reviews for ${shopName}` : 'Customer reviews'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
    >
      <div className="container-page">
        <div className="section-head">
          <div>
            <p className="eyebrow">Reviews</p>
            <h2 className="mt-1">What people say</h2>
          </div>

          {source === 'google' && googleMeta?.rating != null && (
            <p className="text-sm text-steel">
              <span className="font-display text-2xl text-ink">{googleMeta.rating.toFixed(1)}</span>
              {' '}<Stars n={googleMeta.rating} />
              {' '}from {googleMeta.total} Google reviews
            </p>
          )}
          {source === 'owner' && items.length > 1 && (
            <p className="text-sm text-steel">
              <Stars n={items.reduce((s, r) => s + (r.rating ?? 0), 0) / items.length} />
              {' '}
              <span className="ml-1">{items.length} reviews</span>
            </p>
          )}
        </div>

        {/* ---- track ---- */}
        <div
          ref={trackRef}
          onScroll={onScroll}
          className="snap-row mt-8 -mx-1 px-1 py-1"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') { e.preventDefault(); goTo(page + 1); }
            if (e.key === 'ArrowLeft')  { e.preventDefault(); goTo(page - 1); }
          }}
        >
          {items.map((r) => (
            <figure
              key={r.key}
              className="snap-item card flex flex-col p-6 sm:w-[calc(50%-0.5rem)] lg:w-[calc(33.333%-0.667rem)]"
            >
              <Stars n={r.rating} className="text-lg" />

              {/* Italic quote, generous leading — this is the only place
                  on the page where someone reads a paragraph properly. */}
              <blockquote className="clamp-4 mt-4 flex-1 font-serif text-[17px] italic leading-relaxed text-ink">
                &ldquo;{r.text}&rdquo;
              </blockquote>

              <figcaption className="mt-6 flex items-center gap-3 border-t border-steel/15 pt-4">
                {r.photo ? (
                  <img
                    src={r.photo}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="avatar h-10 w-10"
                    onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                  />
                ) : (
                  // Initial in a brass circle beats a grey silhouette,
                  // and it means a review with no photo still looks
                  // deliberate rather than broken.
                  <span className="avatar flex h-10 w-10 items-center justify-center bg-brass/15 font-display text-lg text-brass-dark">
                    {r.author.charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-medium text-ink">{r.author}</span>
                  {r.when && <span className="block text-[13px] text-steel-light">{r.when}</span>}
                </span>
              </figcaption>
            </figure>
          ))}
        </div>

        {/* ---- controls ---- */}
        {pages > 1 && (
          <div className="mt-6 flex items-center justify-center gap-4">
            <button
              onClick={() => goTo(page - 1)}
              className="hidden h-9 w-9 items-center justify-center rounded-full border border-steel/25 text-ink transition-colors hover:border-brass hover:text-brass sm:flex"
              aria-label="Previous reviews"
            >
              ‹
            </button>

            <div className="flex items-center gap-2" role="tablist" aria-label="Review pages">
              {Array.from({ length: pages }, (_, i) => (
                <button
                  key={i}
                  role="tab"
                  aria-selected={i === page}
                  aria-label={`Go to review page ${i + 1}`}
                  onClick={() => goTo(i)}
                  // Hit area is 24px even though the dot is 8px — a 8px
                  // tap target on a phone is unusable.
                  className="flex h-6 w-6 items-center justify-center"
                >
                  <span className={`dot ${i === page ? 'dot-active' : ''}`} />
                </button>
              ))}
            </div>

            <button
              onClick={() => goTo(page + 1)}
              className="hidden h-9 w-9 items-center justify-center rounded-full border border-steel/25 text-ink transition-colors hover:border-brass hover:text-brass sm:flex"
              aria-label="Next reviews"
            >
              ›
            </button>
          </div>
        )}

        {source === 'google' && googleMeta?.mapsUrl && (
          <p className="mt-6 text-center">
            <a href={googleMeta.mapsUrl} target="_blank" rel="noreferrer" className="link text-sm">
              Read all reviews on Google ↗
            </a>
          </p>
        )}
      </div>
    </section>
  );
}
