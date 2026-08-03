import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import advancedFormat from 'dayjs/plugin/advancedFormat';

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(advancedFormat);

export { dayjs };

/** 2500 -> "£25". API always sends pence. Never divide anywhere else. */
export const money = (pence: number | null | undefined) =>
  typeof pence === 'number' ? `£${(pence / 100).toFixed(2).replace(/\.00$/, '')}` : '—';

/** Minutes -> "45 min" / "1 hr 15 min" */
export const duration = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} hr ${m} min` : `${h} hr`;
};

/** All API times are UTC. Always render in the SHOP's timezone. */
export const inShopTz = (iso: string, tz?: string | null) =>
  tz ? dayjs(iso).tz(tz) : dayjs(iso);

/**
 * The one place a time is turned into text.
 *
 * Every screen used to call `dayjs(x).format(...)` directly, which uses
 * the BROWSER's timezone. That is invisible on a laptop sitting in the
 * same city as the shop and completely wrong for anyone else — the bug
 * you find in October when the clocks change.
 */
export const fmt = (iso: string, pattern: string, tz?: string | null) =>
  inShopTz(iso, tz).format(pattern);

export const DAY_NAMES = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
export const DAY_SHORT = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
/** Monday-first order for anything an owner edits — a week starts Monday. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** "09:00:00" -> "9:00am" */
export const prettyTime = (t: string | null | undefined) => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  if (Number.isNaN(h)) return '';
  const suffix = h >= 12 ? 'pm' : 'am';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return m ? `${hh}:${String(m).padStart(2, '0')}${suffix}` : `${hh}${suffix}`;
};

/** "9am – 6pm" or "Closed" for the opening-hours table. */
export const hoursLabel = (h: { is_closed: boolean; open_time: string | null; close_time: string | null }) =>
  h.is_closed || !h.open_time || !h.close_time
    ? 'Closed'
    : `${prettyTime(h.open_time)} – ${prettyTime(h.close_time)}`;

/** Basic client-side email check. The server checks again; this is UX. */
export const looksLikeEmail = (v: string) => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(v.trim());
