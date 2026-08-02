type Review = {
  author: string; photo: string | null; rating: number | null;
  text: string; when: string;
};
export type ReviewData = {
  rating: number | null; total: number;
  mapsUrl: string | null; reviews: Review[];
};

const Stars = ({ n }: { n: number }) => (
  <span className="text-brass" aria-label={`${n} out of 5`}>
    {'★★★★★'.slice(0, n)}
    <span className="text-brass/25">{'★★★★★'.slice(n)}</span>
  </span>
);

/**
 * Google reviews, as Google supplies them: five, unfiltered,
 * attributed, with a link to the full listing. Their terms don't allow
 * cherry-picking the good ones, and a wall of five-stars with no way
 * through to the source reads as fake anyway.
 */
export default function Reviews({ data }: { data: ReviewData | null }) {
  if (!data || data.reviews.length === 0) return null;

  return (
    <section className="border-y border-steel/20 bg-white py-16">
      <div className="mx-auto max-w-5xl px-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-display text-3xl">What people say</h2>
          {data.rating !== null && (
            <p className="text-sm text-steel">
              <span className="font-display text-2xl text-ink">{data.rating.toFixed(1)}</span>
              {' '}<Stars n={Math.round(data.rating)} />
              {' '}from {data.total} Google reviews
            </p>
          )}
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.reviews.map((r, i) => (
            <figure key={i} className="border-l-2 border-brass bg-chalk p-4">
              {r.rating && <Stars n={r.rating} />}
              <blockquote className="mt-2 line-clamp-6 text-sm leading-relaxed">
                {r.text}
              </blockquote>
              <figcaption className="mt-3 flex items-center gap-2 text-xs text-steel">
                {r.photo && <img src={r.photo} alt="" className="h-6 w-6 rounded-full" />}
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
