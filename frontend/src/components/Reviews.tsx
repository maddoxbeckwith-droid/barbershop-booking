import type { ReviewData } from '../lib/api';

// Re-exported so any older import path keeps compiling.
export type { ReviewData };

const Stars = ({ n }: { n: number }) => {
  // Math.round on a null rating produced NaN and sliced the string to
  // "", i.e. no stars at all. Clamp first.
  const filled = Math.max(0, Math.min(5, Math.round(n || 0)));
  return (
    <span className="text-brass" aria-label={`${filled} out of 5`}>
      {'★★★★★'.slice(0, filled)}
      <span className="text-brass/25">{'★★★★★'.slice(filled)}</span>
    </span>
  );
};

/**
 * Google reviews, as Google supplies them: five, unfiltered,
 * attributed, with a link to the full listing. Their terms don't allow
 * cherry-picking the good ones, and a wall of five-stars with no way
 * through to the source reads as fake anyway.
 *
 * NEEDS TESTING: paste a Google Place ID into Shop details, set
 * GOOGLE_PLACES_KEY in the API .env, reload the public page. With
 * either missing this renders nothing, which is the correct fallback.
 */
export default function Reviews({ data }: { data: ReviewData | null }) {
  if (!data || !Array.isArray(data.reviews) || data.reviews.length === 0) return null;

  return (
    <section className="border-y border-steel/20 bg-white py-12 sm:py-16">
      <div className="mx-auto max-w-5xl px-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-display text-3xl">What people say</h2>
          {data.rating !== null && (
            <p className="text-sm text-steel">
              <span className="font-display text-2xl text-ink">{data.rating.toFixed(1)}</span>
              {' '}<Stars n={data.rating} />
              {' '}from {data.total} Google reviews
            </p>
          )}
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.reviews.map((r, i) => (
            <figure key={i} className="border-l-2 border-brass bg-chalk p-4">
              {r.rating !== null && <Stars n={r.rating} />}
              <blockquote className="mt-2 line-clamp-6 text-sm leading-relaxed">
                {r.text}
              </blockquote>
              <figcaption className="mt-3 flex items-center gap-2 text-xs text-steel">
                {r.photo && (
                  <img
                    src={r.photo}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-6 w-6 rounded-full"
                    onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                  />
                )}
                <span>{r.author}</span>
                <span>·</span>
                <span>{r.when}</span>
              </figcaption>
            </figure>
          ))}
        </div>

        {data.mapsUrl && (
          <a href={data.mapsUrl} target="_blank" rel="noreferrer"
            className="mt-6 inline-block text-sm underline underline-offset-4">
            Read all reviews on Google ↗
          </a>
        )}
      </div>
    </section>
  );
}
