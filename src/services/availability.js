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
 */

const SLOT_STEP_MINUTES = 15;
const MIN_LEAD_TIME_MINUTES = 60; // no "book me in 3 minutes"

async function getAvailableSlots({ tenantId, staffId, serviceId, date }) {
  // ---- 1. load everything we need in one round trip each ----
  const [tenantRes, serviceRes, staffRes] = await Promise.all([
    query('SELECT id, timezone FROM tenants WHERE id = $1 AND is_active', [tenantId]),
    query(
      `SELECT id, duration_minutes FROM services
       WHERE id = $1 AND tenant_id = $2 AND is_active`,
      [serviceId, tenantId]
    ),
    query(
      `SELECT id FROM staff WHERE id = $1 AND tenant_id = $2 AND is_active`,
      [staffId, tenantId]
    ),
  ]);

  if (!tenantRes.rows[0]) throw new NotFound('Shop not found');
  if (!serviceRes.rows[0]) throw new NotFound('Service not found');
  if (!staffRes.rows[0]) throw new NotFound('Barber not found');

  const tz = tenantRes.rows[0].timezone;
  const durationMin = serviceRes.rows[0].duration_minutes;

  // Day boundaries in the SHOP's timezone, not the server's.
  const dayStart = DateTime.fromISO(date, { zone: tz }).startOf('day');
  if (!dayStart.isValid) throw new BadRequest('Invalid date');
  const dayEnd = dayStart.endOf('day');
  const dow = dayStart.weekday % 7; // luxon: Mon=1..Sun=7  ->  Sun=0..Sat=6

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

  const shop = hoursRes.rows[0];
  if (!shop || shop.is_closed) return [];          // shop shut that day
  if (availRes.rows.length === 0) return [];       // barber not in that day

  // ---- 2. build the windows the barber could work ----
  const toDateTime = (timeStr) => {
    const [h, m] = timeStr.split(':').map(Number);
    return dayStart.set({ hour: h, minute: m });
  };

  const shopOpen = toDateTime(shop.open_time);
  const shopClose = toDateTime(shop.close_time);

  const workWindows = availRes.rows
    .map((r) => Interval.fromDateTimes(toDateTime(r.start_time), toDateTime(r.end_time)))
    // clip each shift to shop opening hours
    .map((iv) => iv.intersection(Interval.fromDateTimes(shopOpen, shopClose)))
    .filter((iv) => iv && iv.isValid && iv.length('minutes') >= durationMin);

  // ---- 3. everything that blocks a slot ----
  const blocked = [
    ...timeOffRes.rows,
    ...bookingsRes.rows,
  ].map((r) =>
    Interval.fromDateTimes(
      DateTime.fromJSDate(r.starts_at).setZone(tz),
      DateTime.fromJSDate(r.ends_at).setZone(tz)
    )
  );

  const earliest = DateTime.now().setZone(tz).plus({ minutes: MIN_LEAD_TIME_MINUTES });

  // ---- 4. walk the grid ----
  const slots = [];
  for (const window of workWindows) {
    let cursor = window.start;
    while (cursor.plus({ minutes: durationMin }) <= window.end) {
      const slot = Interval.after(cursor, { minutes: durationMin });

      const isFree = !blocked.some((b) => b.overlaps(slot));
      const isFutureEnough = cursor >= earliest;

      if (isFree && isFutureEnough) {
        slots.push({
          startsAt: cursor.toISO(),
          endsAt: slot.end.toISO(),
          label: cursor.toFormat('HH:mm'),
        });
      }
      cursor = cursor.plus({ minutes: SLOT_STEP_MINUTES });
    }
  }

  return slots;
}

/**
 * Which days in a month have at least one slot? Powers the greyed-out
 * days in the date picker so customers don't click into empty days.
 */
async function getAvailableDays({ tenantId, staffId, serviceId, year, month }) {
  const daysInMonth = DateTime.fromObject({ year, month }).daysInMonth;
  const results = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const date = DateTime.fromObject({ year, month, day: d }).toISODate();
    const slots = await getAvailableSlots({ tenantId, staffId, serviceId, date });
    if (slots.length > 0) results.push(date);
  }
  return results;
}

class NotFound extends Error { constructor(m) { super(m); this.status = 404; } }
class BadRequest extends Error { constructor(m) { super(m); this.status = 400; } }

module.exports = { getAvailableSlots, getAvailableDays, SLOT_STEP_MINUTES };
