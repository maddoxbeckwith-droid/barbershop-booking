const express = require('express');
const { DateTime } = require('luxon');
const { query, withTransaction } = require('../db');
const { resolveTenant } = require('../middleware/auth');
const { getAvailableSlots, getAvailableDays } = require('../services/availability');
const { sendBookingConfirmation, sendOwnerAlert } = require('../services/email');
const { getReviews } = require('../services/reviews');

const router = express.Router({ mergeParams: true });

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;

// Everything under /api/shop/:slug/* resolves the tenant first.
router.use('/:slug', resolveTenant);

/**
 * GET /api/shop/:slug — everything the landing page needs, one call.
 *
 * NOTE ON THE "404 BUG": this endpoint was never broken. The frontend
 * was calling `/shop/:slug` instead of `/api/shop/:slug`, so Express
 * fell through to the catch-all 404. Fixed in ShopSite.tsx. What HAS
 * changed here: resolveTenant no longer swallows database errors, and
 * the response now includes `slug` and `shop_name` even when optional
 * columns are null, so the page can always render something.
 *
 * NEEDS TESTING: curl http://localhost:4000/api/shop/<your-slug>
 * — expect 200 with keys shop, staff, services, hours, faqs, portfolio, reviews.
 */
router.get('/:slug', async (req, res, next) => {
  try {
    const [shop, staff, services, hours, faqs, photos] = await Promise.all([
      query(
        `SELECT slug, shop_name, logo_url, hero_image_url, about_text,
                address_line1, address_line2, city, postcode, phone,
                public_email, brand_colour, instagram_url, timezone,
                google_place_id
         FROM tenants WHERE id = $1`,
        [req.tenantId]
      ),
      query(
        `SELECT id, name, bio, photo_url FROM staff
         WHERE tenant_id = $1 AND is_active ORDER BY display_order, name`,
        [req.tenantId]
      ),
      query(
        `SELECT id, name, description, duration_minutes, price_pence
         FROM services WHERE tenant_id = $1 AND is_active
         ORDER BY display_order, name`,
        [req.tenantId]
      ),
      query(
        `SELECT day_of_week, open_time, close_time, is_closed
         FROM shop_hours WHERE tenant_id = $1 ORDER BY day_of_week`,
        [req.tenantId]
      ),
      // FIXED: the frontend keyed the FAQ list on f.id but this query
      // never selected it, so every <details> shared key `undefined`
      // and React reused the wrong DOM node when the list changed.
      query(
        `SELECT id, question, answer FROM faqs WHERE tenant_id = $1
         ORDER BY display_order`,
        [req.tenantId]
      ),
      query(
        `SELECT id, staff_id, photo_url, caption FROM portfolio_photos
         WHERE tenant_id = $1 ORDER BY display_order, created_at DESC`,
        [req.tenantId]
      ),
    ]);

    // Owner-written reviews. Wrapped separately so a shop whose database
    // predates the custom_reviews table still renders its whole page
    // instead of 500ing — they just get no carousel until db:setup runs.
    const customReviews = await query(
      `SELECT id, author, rating, text, photo_url, reviewed_on
       FROM custom_reviews
       WHERE tenant_id = $1 AND is_published
       ORDER BY display_order, created_at DESC`,
      [req.tenantId]
    ).then((r) => r.rows).catch((err) => {
      if (err.code !== '42P01') console.error('custom_reviews query failed:', err.message);
      else console.error('custom_reviews table is missing — run: npm run db:setup');
      return [];
    });

    if (!shop.rows[0]) return res.status(404).json({ error: 'Shop not found' });

    // Reviews are best-effort — a Google outage must not take the
    // whole page down with it.
    // NEEDS TESTING: set google_place_id in Shop details, reload the
    // public page, confirm the reviews block appears. With no key set
    // this is null and the block hides itself, which is correct.
    const reviews = await getReviews(req.tenantId, shop.rows[0].google_place_id).catch((err) => {
      console.error('Reviews unavailable:', err.message);
      return null;
    });

    res.json({
      shop: shop.rows[0],
      reviews,          // Google, or null
      customReviews,    // owner-written; the carousel prefers these
      staff: staff.rows,
      services: services.rows,
      hours: hours.rows,
      faqs: faqs.rows,
      portfolio: photos.rows,
    });
  } catch (err) { next(err); }
});

/** GET /api/shop/:slug/staff/:staffId/services — menu this barber offers. */
router.get('/:slug/staff/:staffId/services', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT s.id, s.name, s.description, s.duration_minutes, s.price_pence
       FROM services s
       WHERE s.tenant_id = $1 AND s.is_active
         AND (
           NOT EXISTS (SELECT 1 FROM staff_services ss WHERE ss.staff_id = $2)
           OR EXISTS (SELECT 1 FROM staff_services ss
                      WHERE ss.staff_id = $2 AND ss.service_id = s.id)
         )
       ORDER BY s.display_order, s.name`,
      [req.tenantId, req.params.staffId]
    );
    res.json({ services: rows });
  } catch (err) {
    // A non-UUID staffId is a client mistake, not a server fault.
    if (err.code === '22P02') return res.status(404).json({ error: 'Barber not found' });
    next(err);
  }
});

/** GET /api/shop/:slug/slots?staffId=&serviceId=&date=YYYY-MM-DD */
router.get('/:slug/slots', async (req, res, next) => {
  try {
    const { staffId, serviceId, date } = req.query;
    if (!staffId || !serviceId || !date) {
      return res.status(400).json({ error: 'staffId, serviceId and date are required' });
    }
    const slots = await getAvailableSlots({
      tenantId: req.tenantId, staffId, serviceId, date,
    });
    res.json({ date, slots });
  } catch (err) { next(err); }
});

/** GET /api/shop/:slug/days?staffId=&serviceId=&year=&month= */
router.get('/:slug/days', async (req, res, next) => {
  try {
    const { staffId, serviceId, year, month } = req.query;
    if (!staffId || !serviceId || !year || !month) {
      return res.status(400).json({ error: 'staffId, serviceId, year and month are required' });
    }
    const days = await getAvailableDays({
      tenantId: req.tenantId,
      staffId,
      serviceId,
      year: Number(year),
      month: Number(month),
    });
    res.json({ days });
  } catch (err) { next(err); }
});

/** POST /api/shop/:slug/bookings — create the booking. */
router.post('/:slug/bookings', async (req, res, next) => {
  const {
    staffId, serviceId, startsAt,
    customerName, customerEmail, customerPhone, notes,
  } = req.body || {};

  // ---- validation: fail loudly and specifically, before touching the DB ----
  if (!staffId || !serviceId || !startsAt || !customerName || !customerEmail) {
    return res.status(400).json({ error: 'Missing required booking details' });
  }
  if (String(customerName).trim().length < 2) {
    return res.status(400).json({ error: 'Please enter your name' });
  }
  if (String(customerName).length > 120) {
    return res.status(400).json({ error: 'That name is too long' });
  }
  if (!EMAIL_RE.test(String(customerEmail).trim())) {
    return res.status(400).json({ error: 'Please enter a valid email address' });
  }
  if (notes && String(notes).length > 1000) {
    return res.status(400).json({ error: 'Please keep notes under 1000 characters' });
  }

  const start = DateTime.fromISO(String(startsAt));
  if (!start.isValid) {
    return res.status(400).json({ error: 'That start time is not a valid date' });
  }
  // EDGE CASE: reject anything in the past outright. The availability
  // re-check below would also catch it, but this gives a clearer message
  // and costs nothing.
  // NEEDS TESTING: POST a booking with startsAt = yesterday, expect 400.
  if (start < DateTime.now()) {
    return res.status(400).json({ error: 'That time has already passed. Please pick another.' });
  }

  try {
    const booking = await withTransaction(async (client) => {
      const { rows: svc } = await client.query(
        `SELECT name, duration_minutes, price_pence FROM services
         WHERE id = $1 AND tenant_id = $2 AND is_active`,
        [serviceId, req.tenantId]
      );
      if (!svc[0]) { const e = new Error('Service not found'); e.status = 404; throw e; }

      // Re-check availability inside the transaction. Between the customer
      // seeing the slot and clicking confirm, someone else may have taken it.
      //
      // FIXED — REAL BUG: the date passed to getAvailableSlots was derived
      // with `new Date(startsAt).toISOString().slice(0,10)`, i.e. the UTC
      // date. For a shop in Europe/London during BST, a 00:30 booking is
      // 23:30 UTC the PREVIOUS day, so we looked up the wrong day's slots,
      // found nothing, and rejected a perfectly valid booking with a 409.
      // The date must be computed in the SHOP's timezone.
      // NEEDS TESTING: with the shop timezone set to Europe/London, book
      // the earliest slot of the day in summer and confirm it succeeds.
      const tz = req.tenantTimezone || 'Europe/London';
      const date = start.setZone(tz).toISODate();

      const stillFree = await getAvailableSlots({
        tenantId: req.tenantId, staffId, serviceId, date,
      });
      const wanted = start.toMillis();
      if (!stillFree.some((s) => DateTime.fromISO(s.startsAt).toMillis() === wanted)) {
        const e = new Error('Sorry, that time was just taken. Please pick another.');
        e.status = 409;
        throw e;
      }

      const { rows } = await client.query(
        `INSERT INTO bookings
           (tenant_id, staff_id, service_id, customer_name, customer_email,
            customer_phone, notes, starts_at, ends_at,
            service_name_at_booking, price_pence_at_booking)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,
                 $8::timestamptz + ($9 || ' minutes')::interval, $10, $11)
         RETURNING *`,
        [req.tenantId, staffId, serviceId, String(customerName).trim(),
         String(customerEmail).trim().toLowerCase(),
         customerPhone ? String(customerPhone).trim() : null,
         notes ? String(notes).trim() : null,
         start.toUTC().toISO(),
         svc[0].duration_minutes, svc[0].name, svc[0].price_pence]
      );
      return rows[0];
    });

    // Email failure must NOT lose the booking — it's already committed.
    // NEEDS TESTING: make a booking with RESEND_API_KEY blank and confirm
    // the confirmation email body prints to the API console.
    sendBookingConfirmation(booking).catch((e) => console.error('Confirmation email failed:', e.message));
    sendOwnerAlert(booking).catch((e) => console.error('Owner alert email failed:', e.message));

    res.status(201).json({ booking });
  } catch (err) {
    // Postgres exclusion constraint fired = genuine race condition.
    // NEEDS TESTING: fire two identical bookings at once (see test.sh
    // step 7) and confirm exactly one 201 and one 409.
    if (err.code === '23P01') {
      return res.status(409).json({ error: 'Sorry, that time was just taken. Please pick another.' });
    }
    if (err.code === '22P02') {
      return res.status(400).json({ error: 'Invalid barber or service' });
    }
    next(err);
  }
});

/** GET /api/shop/:slug/bookings/:token — customer views their booking. */
router.get('/:slug/bookings/:token', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT b.id, b.customer_name, b.starts_at, b.ends_at, b.status,
              b.service_name_at_booking, b.price_pence_at_booking,
              s.name AS staff_name, t.shop_name, t.timezone,
              t.address_line1, t.city, t.postcode, t.phone
       FROM bookings b
       JOIN staff s ON s.id = b.staff_id
       JOIN tenants t ON t.id = b.tenant_id
       WHERE b.cancellation_token = $1 AND b.tenant_id = $2`,
      [req.params.token, req.tenantId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Booking not found' });
    res.json({ booking: rows[0] });
  } catch (err) {
    if (err.code === '22P02') return res.status(404).json({ error: 'Booking not found' });
    next(err);
  }
});

/** POST /api/shop/:slug/bookings/:token/cancel — customer self-service cancel. */
router.post('/:slug/bookings/:token/cancel', async (req, res, next) => {
  try {
    const { rows } = await query(
      `UPDATE bookings SET status = 'cancelled'
       WHERE cancellation_token = $1 AND tenant_id = $2 AND status = 'confirmed'
       RETURNING id`,
      [req.params.token, req.tenantId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Booking not found or already cancelled' });
    res.json({ cancelled: true });
  } catch (err) {
    if (err.code === '22P02') return res.status(404).json({ error: 'Booking not found' });
    next(err);
  }
});

module.exports = router;
