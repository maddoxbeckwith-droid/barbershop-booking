const express = require('express');
const { query, withTransaction } = require('../db');
const { resolveTenant } = require('../middleware/auth');
const { getAvailableSlots, getAvailableDays } = require('../services/availability');
const { sendBookingConfirmation, sendOwnerAlert } = require('../services/email');
const { getReviews } = require('../services/reviews');

const router = express.Router({ mergeParams: true });

// Everything under /api/shop/:slug/* resolves the tenant first.
router.use('/:slug', resolveTenant);

/** GET /api/shop/:slug — everything the landing page needs, one call. */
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
      query(
        `SELECT question, answer FROM faqs WHERE tenant_id = $1
         ORDER BY display_order`,
        [req.tenantId]
      ),
      query(
        `SELECT id, staff_id, photo_url, caption FROM portfolio_photos
         WHERE tenant_id = $1 ORDER BY display_order, created_at DESC`,
        [req.tenantId]
      ),
    ]);

    // Reviews are best-effort — a Google outage must not take the
    // whole page down with it.
    const reviews = await getReviews(req.tenantId, shop.rows[0].google_place_id)
      .catch(() => null);

    res.json({
      shop: shop.rows[0],
      reviews,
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
  } catch (err) { next(err); }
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
  const { staffId, serviceId, startsAt, customerName, customerEmail, customerPhone, notes } = req.body;

  if (!staffId || !serviceId || !startsAt || !customerName || !customerEmail) {
    return res.status(400).json({ error: 'Missing required booking details' });
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(customerEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address' });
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
      const date = new Date(startsAt).toISOString().slice(0, 10);
      const stillFree = await getAvailableSlots({
        tenantId: req.tenantId, staffId, serviceId, date,
      });
      if (!stillFree.some((s) => new Date(s.startsAt).getTime() === new Date(startsAt).getTime())) {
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
        [req.tenantId, staffId, serviceId, customerName.trim(), customerEmail.trim().toLowerCase(),
         customerPhone || null, notes || null, startsAt,
         svc[0].duration_minutes, svc[0].name, svc[0].price_pence]
      );
      return rows[0];
    });

    // Email failure must NOT lose the booking — it's already committed.
    sendBookingConfirmation(booking).catch(console.error);
    sendOwnerAlert(booking).catch(console.error);

    res.status(201).json({ booking });
  } catch (err) {
    // Postgres exclusion constraint fired = genuine race condition
    if (err.code === '23P01') {
      return res.status(409).json({ error: 'Sorry, that time was just taken. Please pick another.' });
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
              s.name AS staff_name, t.shop_name, t.address_line1, t.phone
       FROM bookings b
       JOIN staff s ON s.id = b.staff_id
       JOIN tenants t ON t.id = b.tenant_id
       WHERE b.cancellation_token = $1 AND b.tenant_id = $2`,
      [req.params.token, req.tenantId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Booking not found' });
    res.json({ booking: rows[0] });
  } catch (err) { next(err); }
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
  } catch (err) { next(err); }
});

module.exports = router;
