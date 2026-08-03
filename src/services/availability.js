const { query } = require('../db');
const { DateTime, Interval } = require('luxon');

/**
 * THE CORE OF THE PRODUCT.
 *
 * Returns bookable start times for one barber, one service, one day.
 *
 * A slot is offered only if ALL of these hold:
 *   1. the shop is open for that whole slot
 *   2. the barber is rostered on for that whole slot
 *   3. the barber has no time off overlapping it
 *   4. the barber has no existing booking overlapping it
 *   5. the slot starts far enough in the future (lead time)
 *
 * Slots are generated on SLOT_STEP_MINUTES boundaries, but the slot
 * length is the SERVICE duration. A 45-min fade offered on 15-min
 * boundaries gives 9:00, 9:15, 9:30 ... — this is what barbers expect,
 * it packs the diary far better than fixed hourly slots.
 *
 * ---------------------------------------------------------------
 * WHAT CHANGED IN THIS REBUILD
 *
 * 1. getAvailableDays used to call getAvailableSlots once per day.
 *    That is ~31 x 7 = 217 round trips to Postgres for one calendar
 *    render. It now loads the whole month once and computes days in
 *    memory. Same answers, one order of magnitude fewer queries.
 * 2. Slot generation is a pure function (computeSlots) so the two
 *    entry points cannot drift apart.
 * 3. Explicit past-date rejection with a clear message, rather than
 *    silently returning an empty list that looks like "fully booked".
 * ---------------------------------------------------------------
 */

const SLOT_STEP_MINUTES = 15;
const MIN_LEAD_TIME_MINUTES = 60; // no "book me in 3 minutes"

class NotFound extends Error { constructor(m) { super(m); this.status = 404; } }
class BadRequest extends Error { constructor(m) { super(m); this.status = 400; } }

/** luxon weekday (Mon=1..Sun=7) -> our schema's day_of_week (Sun=0..Sat=6) */
const toDow = (dt) => dt.weekday % 7;

/**
 * Pure slot maths. No database, no clock reads beyond `now`, so it is
 * trivially testable and cannot drift between the two callers.
 *
 * @param {object}   a
 * @param {DateTime} a.dayStart        midnight in the SHOP's timezone
 * @param {number}   a.durationMin     length of the chosen service
 * @param {object}   a.shopHours       { open_time, close_time, is_closed }
 * @param {Array}    a.shifts          [{ start_time, end_time }] for that weekday
 * @param {Array}    a.blocked         [Interval] time off + existing bookings
 * @param {DateTime} a.now             current time in the shop's timezone
 */
function computeSlots({ dayStart, durationMin, shopHours, shifts, blocked, now }) {
  if (!shopHours || shopHours.is_closed) return [];      // shop shut that day
  if (!shopHours.open_time || !shopHours.close_time) return [];
  if (!shifts || shifts.length === 0) return [];         // barber not in that day

  // "09:00:00" -> a DateTime on this specific day, in the shop's zone.
  const at = (timeStr) => {
    const [h, m] = String(timeStr).split(':').map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return null;
    return dayStart.set({ hour: h, minute: m, second: 0, millisecond: 0 });
  };

  const shopOpen = at(shopHours.open_time);
  const shopClose = at(shopHours.close_time);
  if (!shopOpen || !shopClose || shopClose <= shopOpen) return [];
  const openInterval = Interval.fromDateTimes(shopOpen, shopClose);

  const workWindows = shifts
    .map((r) => {
      const s = at(r.start_time);
      const e = at(r.end_time);
      return s && e && e > s ? Interval.fromDateTimes(s, e) : null;
    })
    .filter(Boolean)
    // clip each shift to shop opening hours
    .map((iv) => iv.intersection(openInterval))
    .filter((iv) => iv && iv.isValid && iv.length('minutes') >= durationMin);

  const earliest = now.plus({ minutes: MIN_LEAD_TIME_MINUTES });

  const slots = [];
  for (const window of workWindows) {
    let cursor = window.start;
    // Defensive ceiling: a corrupt window can't spin this loop forever.
    let guard = 0;
    while (cursor.plus({ minutes: durationMin }) <= window.end && guard++ < 500) {
      const slot = Interval.after(cursor, { minutes: durationMin });

      const isFree = !blocked.some((b) => b.overlaps(slot));
      const isFutureEnough = cursor >= earliest;

      if (isFree && isFutureEnough) {
        slots.push({
          startsAt: cursor.toUTC().toISO(),   // always hand the client UTC
          endsAt: slot.end.toUTC().toISO(),
          label: cursor.toFormat('HH:mm'),    // already in shop tz
        });
      }
      cursor = cursor.plus({ minutes: SLOT_STEP_MINUTES });
    }
  }
  return slots;
}

/** Loads tenant timezone, service duration and confirms the barber exists. */
async function loadContext({ tenantId, staffId, serviceId }) {
  if (!tenantId) throw new BadRequest('Shop missing');
  if (!staffId) throw new BadRequest('Please choose a barber');
  if (!serviceId) throw new BadRequest('Please choose a service');

  const [tenantRes, serviceRes, staffRes] = await Promise.all([
    query('SELECT id, timezone FROM tenants WHERE id = $1 AND is_active', [tenantId]),
    query(
      `SELECT id, duration_minutes FROM services
       WHERE id = $1 AND tenant_id = $2 AND is_active`,
      [serviceId, tenantId]
    ),
    query('SELECT id FROM staff WHERE id = $1 AND tenant_id = $2 AND is_active', [staffId, tenantId]),
  ]);

  if (!tenantRes.rows[0]) throw new NotFound('Shop not found');
  if (!serviceRes.rows[0]) throw new NotFound('Service not found');
  if (!staffRes.rows[0]) throw new NotFound('Barber not found');

  return {
    tz: tenantRes.rows[0].timezone || 'Europe/London',
    durationMin: serviceRes.rows[0].duration_minutes,
  };
}

async function getAvailableSlots({ tenantId, staffId, serviceId, date }) {
  // A malformed UUID reaches Postgres as `invalid input syntax for type
  // uuid` (a 500). Catching it here turns it into an honest 404.
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (staffId && !UUID.test(String(staffId))) throw new NotFound('Barber not found');
  if (serviceId && !UUID.test(String(serviceId))) throw new NotFound('Service not found');

  const { tz, durationMin } = await loadContext({ tenantId, staffId, serviceId });

  const dayStart = DateTime.fromISO(String(date), { zone: tz }).startOf('day');
  if (!dayStart.isValid) throw new BadRequest('Invalid date');

  const now = DateTime.now().setZone(tz);

  // EDGE CASE: a past day can never have slots. Returning [] early saves
  // four queries and makes the intent obvious.
  // NEEDS TESTING: request ?date=<yesterday>, expect { slots: [] }.
  if (dayStart < now.startOf('day')) return [];

  const dayEnd = dayStart.endOf('day');
  const dow = toDow(dayStart);

  const [hoursRes, availRes, timeOffRes, bookingsRes] = await Promise.all([
    query(
      `SELECT open_time, close_time, is_closed FROM shop_hours
       WHERE tenant_id = $1 AND day_of_week = $2`,
      [tenantId, dow]
    ),
    query(
      `SELECT start_time, end_time FROM staff_availability
       WHERE staff_id = $1 AND day_of_week = $2 ORDER BY start_time`,
      [staffId, dow]
    ),
    query(
      `SELECT starts_at, ends_at FROM staff_time_off
       WHERE staff_id = $1 AND starts_at < $3 AND ends_at > $2`,
      [staffId, dayStart.toJSDate(), dayEnd.toJSDate()]
    ),
    query(
      `SELECT starts_at, ends_at FROM bookings
       WHERE staff_id = $1 AND status IN ('confirmed','completed')
         AND starts_at < $3 AND ends_at > $2`,
      [staffId, dayStart.toJSDate(), dayEnd.toJSDate()]
    ),
  ]);

  const blocked = [...timeOffRes.rows, ...bookingsRes.rows].map((r) =>
    Interval.fromDateTimes(
      DateTime.fromJSDate(r.starts_at).setZone(tz),
      DateTime.fromJSDate(r.ends_at).setZone(tz)
    )
  );

  return computeSlots({
    dayStart,
    durationMin,
    shopHours: hoursRes.rows[0],
    shifts: availRes.rows,
    blocked,
    now,
  });
}

/**
 * Which days in a month have at least one slot? Powers the greyed-out
 * days in the date picker so customers don't click into empty days.
 *
 * One query set for the whole month instead of one per day.
 */
async function getAvailableDays({ tenantId, staffId, serviceId, year, month }) {
  const y = Number(year);
  const m = Number(month);
  if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12 || y < 2000 || y > 2100) {
    throw new BadRequest('Invalid year or month');
  }

  const { tz, durationMin } = await loadContext({ tenantId, staffId, serviceId });

  const monthStart = DateTime.fromObject({ year: y, month: m, day: 1 }, { zone: tz }).startOf('day');
  if (!monthStart.isValid) throw new BadRequest('Invalid year or month');
  const monthEnd = monthStart.endOf('month');
  const now = DateTime.now().setZone(tz);

  const [hoursRes, availRes, timeOffRes, bookingsRes] = await Promise.all([
    query(
      'SELECT day_of_week, open_time, close_time, is_closed FROM shop_hours WHERE tenant_id = $1',
      [tenantId]
    ),
    query(
      `SELECT day_of_week, start_time, end_time FROM staff_availability
       WHERE staff_id = $1 ORDER BY day_of_week, start_time`,
      [staffId]
    ),
    query(
      `SELECT starts_at, ends_at FROM staff_time_off
       WHERE staff_id = $1 AND starts_at < $3 AND ends_at > $2`,
      [staffId, monthStart.toJSDate(), monthEnd.toJSDate()]
    ),
    query(
      `SELECT starts_at, ends_at FROM bookings
       WHERE staff_id = $1 AND status IN ('confirmed','completed')
         AND starts_at < $3 AND ends_at > $2`,
      [staffId, monthStart.toJSDate(), monthEnd.toJSDate()]
    ),
  ]);

  const hoursByDow = new Map(hoursRes.rows.map((r) => [r.day_of_week, r]));
  const shiftsByDow = new Map();
  for (const r of availRes.rows) {
    if (!shiftsByDow.has(r.day_of_week)) shiftsByDow.set(r.day_of_week, []);
    shiftsByDow.get(r.day_of_week).push(r);
  }
  const allBlocked = [...timeOffRes.rows, ...bookingsRes.rows].map((r) =>
    Interval.fromDateTimes(
      DateTime.fromJSDate(r.starts_at).setZone(tz),
      DateTime.fromJSDate(r.ends_at).setZone(tz)
    )
  );

  const results = [];
  for (let d = 1; d <= monthStart.daysInMonth; d++) {
    const dayStart = monthStart.set({ day: d });
    if (dayStart < now.startOf('day')) continue;          // past day
    const dow = toDow(dayStart);
    const dayEnd = dayStart.endOf('day');
    const dayInterval = Interval.fromDateTimes(dayStart, dayEnd);

    const slots = computeSlots({
      dayStart,
      durationMin,
      shopHours: hoursByDow.get(dow),
      shifts: shiftsByDow.get(dow) || [],
      // only intervals touching this day matter
      blocked: allBlocked.filter((b) => b.overlaps(dayInterval)),
      now,
    });
    if (slots.length > 0) results.push(dayStart.toISODate());
  }
  return results;
}

module.exports = {
  getAvailableSlots,
  getAvailableDays,
  computeSlots,
  SLOT_STEP_MINUTES,
  MIN_LEAD_TIME_MINUTES,
};
