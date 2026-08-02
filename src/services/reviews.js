const { query } = require('../db');

/**
 * Google reviews, fetched SERVER-SIDE.
 *
 * The API key lives in the backend .env and never reaches the browser.
 * If this ran in the frontend, the key would be sitting in the JS
 * bundle that every visitor downloads — a referrer restriction makes
 * that survivable, not safe.
 *
 * Google's terms only expose the five reviews they choose, and they
 * cannot be reordered or filtered. So this shows five, attributed, with
 * a link out to the full listing. Cached for 24h: the Places API is
 * billed per call and a barbershop's reviews do not change hourly.
 */

const CACHE_HOURS = 24;

async function getReviews(tenantId, placeId) {
  if (!placeId) return null;

  const cached = await query(
    `SELECT payload, fetched_at FROM review_cache
     WHERE tenant_id = $1 AND fetched_at > NOW() - INTERVAL '${CACHE_HOURS} hours'`,
    [tenantId]
  );
  if (cached.rows[0]) return cached.rows[0].payload;

  const key = process.env.GOOGLE_PLACES_KEY;
  if (!key) return null;

  const res = await fetch(
    `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`,
    {
      headers: {
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask':
          'displayName,rating,userRatingCount,googleMapsUri,reviews',
      },
    }
  );

  if (!res.ok) {
    console.error('Google Places error', res.status, await res.text());
    // Fall back to whatever is cached, even if stale. A stale review
    // block beats an empty hole on a customer's landing page.
    const stale = await query(
      'SELECT payload FROM review_cache WHERE tenant_id = $1',
      [tenantId]
    );
    return stale.rows[0]?.payload ?? null;
  }

  const place = await res.json();
  const payload = {
    rating: place.rating ?? null,
    total: place.userRatingCount ?? 0,
    mapsUrl: place.googleMapsUri ?? null,
    reviews: (place.reviews ?? []).map((r) => ({
      author: r.authorAttribution?.displayName ?? 'Google user',
      photo: r.authorAttribution?.photoUri ?? null,
      rating: r.rating ?? null,
      text: r.originalText?.text ?? r.text?.text ?? '',
      when: r.relativePublishTimeDescription ?? '',
    })),
  };

  await query(
    `INSERT INTO review_cache (tenant_id, payload, fetched_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (tenant_id) DO UPDATE SET payload = $2, fetched_at = NOW()`,
    [tenantId, payload]
  );

  return payload;
}

module.exports = { getReviews };
