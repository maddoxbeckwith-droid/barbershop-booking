const RAW_BASE = (import.meta.env.VITE_API_URL ?? 'http://localhost:4000') as string;
/** Trailing slash in the env var used to produce `//api/shop/...`. */
export const BASE = RAW_BASE.replace(/\/+$/, '');

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/**
 * THE 404 BUG, KILLED AT THE ROOT.
 *
 * ShopSite called `api('/shop/slug')` while every other caller used
 * `api('/api/shop/slug')`. The server has no `/shop` route, so it
 * returned its catch-all 404 and the page rendered "Not found".
 *
 * Rather than fix the one call site and wait for the next one, every
 * path is normalised here. Pass `/shop/x` or `/api/shop/x` — both hit
 * `/api/shop/x`. Absolute URLs are passed through untouched.
 */
function resolve(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const p = path.startsWith('/') ? path : `/${path}`;
  return `${BASE}${p.startsWith('/api/') || p === '/health' ? p : `/api${p}`}`;
}

/**
 * Turns a stored image path into something an <img> can load.
 * The API stores "/uploads/logos/x.jpg"; the browser is on :5173 and
 * needs "http://localhost:4000/uploads/logos/x.jpg". Absolute URLs
 * (older records where the owner pasted a link) pass straight through.
 */
export function assetUrl(path: string | null | undefined): string | undefined {
  if (!path) return undefined;
  if (/^(https?:)?\/\//i.test(path) || path.startsWith('data:')) return path;
  return `${BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

type Opts = {
  method?: string;
  body?: unknown;
  token?: string | null;
  /** Milliseconds before giving up. Default 15s. */
  timeoutMs?: number;
  /** Retries for transient network/5xx failures. GET only by default. */
  retries?: number;
  signal?: AbortSignal;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function once<T>(path: string, opts: Opts): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 15_000);

  // Let a caller-supplied signal also abort us.
  if (opts.signal) opts.signal.addEventListener('abort', () => controller.abort(), { once: true });

  let res: Response;
  try {
    res = await fetch(resolve(path), {
      method: opts.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: controller.signal,
    });
  } catch (e) {
    // fetch only rejects on network failure or abort — never on 4xx/5xx.
    // Status 0 marks "we never reached the server", which callers use to
    // decide whether a retry is worth attempting.
    const aborted = (e as Error).name === 'AbortError';
    throw new ApiError(
      aborted
        ? 'That took too long. Check your connection and try again.'
        : "Can't reach the booking system. Check your connection and try again.",
      0
    );
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    // An HTML error page from a proxy, or the Vite dev server answering
    // because VITE_API_URL is wrong. Say so instead of "unexpected token <".
    if (!res.ok) throw new ApiError(`Server returned ${res.status}`, res.status);
    throw new ApiError('The server sent something unreadable', res.status);
  }

  if (!res.ok) throw new ApiError(data.error ?? `Something went wrong (${res.status})`, res.status);
  return data as T;
}

/**
 * Retries only what is safe to retry: connection failures and 5xx on
 * GET requests. A POST that timed out may well have created a booking,
 * so replaying it could double-book someone.
 * NEEDS TESTING: stop the API mid-session, click around, confirm you get
 * "Can't reach the booking system" rather than a silent blank screen.
 */
export async function api<T>(path: string, opts: Opts = {}): Promise<T> {
  const method = (opts.method ?? 'GET').toUpperCase();
  const retries = opts.retries ?? (method === 'GET' ? 2 : 0);

  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await once<T>(path, opts);
    } catch (e) {
      lastErr = e;
      const err = e as ApiError;
      const worthRetrying = err.status === 0 || err.status >= 500;
      if (attempt === retries || !worthRetrying) throw err;
      await sleep(300 * (attempt + 1)); // 300ms, 600ms
    }
  }
  throw lastErr;
}

/**
 * Multipart upload. Deliberately NOT using `api()` — setting
 * Content-Type by hand on a FormData body strips the multipart boundary
 * and multer then sees zero files. Let the browser set the header.
 * NEEDS TESTING: upload a logo and confirm the API logs a file, not
 * "Unexpected end of form".
 */
export async function upload<T>(
  path: string,
  form: FormData,
  token?: string | null
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(resolve(path), {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    });
  } catch {
    throw new ApiError("Couldn't reach the server to upload that image.", 0);
  }
  const text = await res.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let data: any = {};
  try { data = text ? JSON.parse(text) : {}; } catch { /* fall through */ }
  if (!res.ok) throw new ApiError(data.error ?? `Upload failed (${res.status})`, res.status);
  return data as T;
}

// ---- shapes returned by the backend ----
export type Shop = {
  slug: string; shop_name: string; logo_url: string | null;
  hero_image_url: string | null; about_text: string | null;
  address_line1: string | null; address_line2: string | null;
  city: string | null; postcode: string | null; phone: string | null;
  public_email: string | null; brand_colour: string | null;
  instagram_url: string | null; timezone: string;
  google_place_id?: string | null;
};
export type Staff = { id: string; name: string; bio: string | null; photo_url: string | null };
export type Service = {
  id: string; name: string; description: string | null;
  duration_minutes: number; price_pence: number;
};
export type Hours = {
  day_of_week: number; open_time: string | null;
  close_time: string | null; is_closed: boolean;
};
/** `id` is now returned by the API so React keys are stable. */
export type Faq = { id?: string; question: string; answer: string };
export type Photo = { id: string; staff_id: string | null; photo_url: string; caption: string | null };
export type Slot = { startsAt: string; endsAt: string; label: string };
export type Booking = {
  id: string; staff_id: string; customer_name: string;
  customer_email: string; customer_phone: string | null;
  starts_at: string; ends_at: string; status: string; notes: string | null;
  service_name_at_booking: string; price_pence_at_booking: number;
  staff_name?: string; cancellation_token?: string;
};

/**
 * MOVED HERE from components/Reviews.tsx.
 * ShopSite imported ReviewData from this module while it was only
 * exported from the component — `npm run build` failed on it every
 * time even though `npm run dev` appeared fine (esbuild strips type
 * imports, tsc does not).
 */
export type Review = {
  author: string; photo: string | null; rating: number | null;
  text: string; when: string;
};
export type ReviewData = {
  rating: number | null; total: number;
  mapsUrl: string | null; reviews: Review[];
};

/** Owner-written review. Separate from the Google cache on purpose. */
export type CustomReview = {
  id: string;
  author: string;
  rating: number;
  text: string;
  photo_url: string | null;
  reviewed_on: string | null;
  display_order?: number;
  is_published?: boolean;
  created_at?: string;
};

/** What the carousel actually renders, whatever the source was. */
export type CarouselReview = {
  key: string;
  author: string;
  rating: number | null;
  text: string;
  photo: string | null;
  when: string;
};

export type ShopPayload = {
  shop: Shop;
  staff: Staff[];
  services: Service[];
  hours: Hours[];
  faqs: Faq[];
  portfolio: Photo[];
  reviews: ReviewData | null;
  /** May be absent if the API predates the custom_reviews table. */
  customReviews?: CustomReview[];
};

/** A row in the public landing-page directory. */
export type DirectoryShop = {
  slug: string;
  name: string;
  address: string | null;
  city: string | null;
  postcode: string | null;
  logo_url: string | null;
  hero_image_url: string | null;
  about_text: string | null;
  barber_count: number;
};

/** Landing page "For barbers" form. `website` is the honeypot. */
export type LeadInput = {
  shopName: string;
  ownerName: string;
  email: string;
  phone?: string;
  city?: string;
  message?: string;
  website?: string;
};

export type Analytics = {
  period: string;
  revenue: { total_pence: number; bookings: number; average_per_booking: number };
  bookings: {
    total: number; completed: number; cancelled: number;
    no_show: number; upcoming: number;
  };
  staff: { staff_id: string; staff_name: string; bookings: number; revenue_pence: number }[];
  services: { service_id: string; service_name: string; bookings: number; revenue_pence: number }[];
  busiest_day: string | null;
  busiest_hour: string | null;
  by_day: { day: string; bookings: number }[];
  by_hour: { hour: number; bookings: number }[];
  monthly_trend: { month: string; month_key: string; revenue_pence: number; bookings: number }[];
};

export type Summary = {
  today_count: number;
  week_count: number;
  week_revenue_pence: number;
  no_shows_30d: number;
};
