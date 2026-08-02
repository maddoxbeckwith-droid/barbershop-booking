import type { ReviewData } from './components/Reviews';

/**
 * DEMO ONLY — paste reviews here by hand.
 *
 * Used only when the backend returns no reviews (no Google key set, or
 * no Place ID on the shop). The moment real reviews come through the
 * API, these are ignored automatically.
 *
 * Set DEMO_REVIEWS to null to switch this off entirely.
 *
 * Before a paying shop goes live, use the real thing: put
 * GOOGLE_PLACES_KEY in the backend .env and the shop's Place ID in
 * Shop details. Hand-copied reviews go stale the day after you paste
 * them, and Google's terms don't allow republishing their review
 * content outside their API.
 */

export const DEMO_REVIEWS: ReviewData | null = {
  rating: 4.8,
  total: 127,
  mapsUrl: null,

  reviews: [
    {
      author: 'Paste the reviewer name',
      photo: null,
      rating: 5,
      text: 'Paste what they wrote here.',
      when: '2 weeks ago',
    },
    {
      author: 'Second reviewer',
      photo: null,
      rating: 5,
      text: 'Paste the second review here.',
      when: 'a month ago',
    },
    {
      author: 'Third reviewer',
      photo: null,
      rating: 4,
      text: 'Paste the third review here.',
      when: '2 months ago',
    },
  ],
};
