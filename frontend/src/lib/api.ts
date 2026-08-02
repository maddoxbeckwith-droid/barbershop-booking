const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type Opts = { method?: string; body?: unknown; token?: string | null };

export async function api<T>(path: string, opts: Opts = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: opts.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });

  const text = await res.text();
  const data = text ? JSON.parse(text) : {};

  if (!res.ok) {
    throw new ApiError(data.error ?? 'Something went wrong', res.status);
  }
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
export type Faq = { question: string; answer: string };
export type Photo = { id: string; staff_id: string | null; photo_url: string; caption: string | null };
export type Slot = { startsAt: string; endsAt: string; label: string };
export type Booking = {
  id: string; staff_id: string; customer_name: string;
  customer_email: string; customer_phone: string | null;
  starts_at: string; ends_at: string; status: string; notes: string | null;
  service_name_at_booking: string; price_pence_at_booking: number;
  staff_name?: string; cancellation_token?: string;
};
