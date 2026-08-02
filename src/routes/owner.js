const express = require('express');
const bcrypt = require('bcryptjs');
const { query } = require('../db');
const { requireOwner } = require('../middleware/auth');

const router = express.Router();
router.use(requireOwner);   // every route below is tenant-scoped by token

// ---------------- SHOP SETTINGS ----------------

router.get('/shop', async (req, res, next) => {
  try {
    const { rows } = await query('SELECT * FROM tenants WHERE id = $1', [req.tenantId]);
    const { staff_password_hash, ...shop } = rows[0];
    res.json({ shop, staffPasswordSet: Boolean(staff_password_hash) });
  } catch (err) { next(err); }
});

router.patch('/shop', async (req, res, next) => {
  const allowed = ['shop_name','logo_url','hero_image_url','about_text','address_line1',
                   'address_line2','city','postcode','phone','public_email',
                   'brand_colour','instagram_url','timezone','google_place_id'];
  const updates = Object.entries(req.body).filter(([k]) => allowed.includes(k));
  if (!updates.length) return res.status(400).json({ error: 'Nothing to update' });

  const set = updates.map(([k], i) => `${k} = $${i + 2}`).join(', ');
  try {
    const { rows } = await query(
      `UPDATE tenants SET ${set} WHERE id = $1 RETURNING *`,
      [req.tenantId, ...updates.map(([, v]) => v)]
    );
    res.json({ shop: rows[0] });
  } catch (err) { next(err); }
});

/** Set the shared staff password. */
router.put('/staff-password', async (req, res, next) => {
  const { password } = req.body;
  if (!password || password.length < 6) {
    return res.status(400).json({ error: 'Staff password must be at least 6 characters' });
  }
  try {
    const hash = await bcrypt.hash(password, 12);
    await query('UPDATE tenants SET staff_password_hash = $1 WHERE id = $2', [hash, req.tenantId]);
    res.json({ updated: true });
  } catch (err) { next(err); }
});

// ---------------- STAFF ----------------

router.get('/staff', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT s.*,
        COALESCE(json_agg(json_build_object(
          'dayOfWeek', a.day_of_week, 'startTime', a.start_time, 'endTime', a.end_time
        )) FILTER (WHERE a.id IS NOT NULL), '[]') AS availability
       FROM staff s
       LEFT JOIN staff_availability a ON a.staff_id = s.id
       WHERE s.tenant_id = $1 AND s.is_active
       GROUP BY s.id ORDER BY s.display_order, s.name`,
      [req.tenantId]
    );
    res.json({ staff: rows });
  } catch (err) { next(err); }
});

router.post('/staff', async (req, res, next) => {
  const { name, bio, photoUrl, email, phone } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });
  try {
    const { rows } = await query(
      `INSERT INTO staff (tenant_id, name, bio, photo_url, email, phone)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [req.tenantId, name, bio || null, photoUrl || null, email || null, phone || null]
    );
    res.status(201).json({ staff: rows[0] });
  } catch (err) { next(err); }
});

router.patch('/staff/:id', async (req, res, next) => {
  const allowed = ['name','bio','photo_url','email','phone','display_order'];
  const updates = Object.entries(req.body).filter(([k]) => allowed.includes(k));
  if (!updates.length) return res.status(400).json({ error: 'Nothing to update' });
  const set = updates.map(([k], i) => `${k} = $${i + 3}`).join(', ');
  try {
    const { rows } = await query(
      `UPDATE staff SET ${set} WHERE id = $1 AND tenant_id = $2 RETURNING *`,
      [req.params.id, req.tenantId, ...updates.map(([, v]) => v)]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Barber not found' });
    res.json({ staff: rows[0] });
  } catch (err) { next(err); }
});

/** Soft delete — keeps past bookings intact. */
router.delete('/staff/:id', async (req, res, next) => {
  try {
    const { rows: future } = await query(
      `SELECT COUNT(*)::int AS n FROM bookings
       WHERE staff_id = $1 AND tenant_id = $2
         AND starts_at > NOW() AND status = 'confirmed'`,
      [req.params.id, req.tenantId]
    );
    if (future[0].n > 0) {
      return res.status(409).json({
        error: `This barber has ${future[0].n} upcoming booking(s). Cancel or move them first.`,
        upcomingBookings: future[0].n,
      });
    }
    await query(
      'UPDATE staff SET is_active = FALSE WHERE id = $1 AND tenant_id = $2',
      [req.params.id, req.tenantId]
    );
    res.json({ deleted: true });
  } catch (err) { next(err); }
});

/** Replace a barber's weekly rota in one call. */
router.put('/staff/:id/availability', async (req, res, next) => {
  const { availability } = req.body; // [{dayOfWeek, startTime, endTime}, ...]
  if (!Array.isArray(availability)) return res.status(400).json({ error: 'availability must be an array' });
  try {
    await query(
      'DELETE FROM staff_availability WHERE staff_id = $1 AND tenant_id = $2',
      [req.params.id, req.tenantId]
    );
    for (const a of availability) {
      await query(
        `INSERT INTO staff_availability (tenant_id, staff_id, day_of_week, start_time, end_time)
         VALUES ($1,$2,$3,$4,$5)`,
        [req.tenantId, req.params.id, a.dayOfWeek, a.startTime, a.endTime]
      );
    }
    res.json({ updated: true });
  } catch (err) { next(err); }
});

// ---------------- SERVICES ----------------

router.get('/services', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT * FROM services WHERE tenant_id = $1 AND is_active
       ORDER BY display_order, name`,
      [req.tenantId]
    );
    res.json({ services: rows });
  } catch (err) { next(err); }
});

router.post('/services', async (req, res, next) => {
  const { name, description, durationMinutes, pricePence } = req.body;
  if (!name || !durationMinutes || pricePence == null) {
    return res.status(400).json({ error: 'Name, duration and price are required' });
  }
  try {
    const { rows } = await query(
      `INSERT INTO services (tenant_id, name, description, duration_minutes, price_pence)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [req.tenantId, name, description || null, durationMinutes, pricePence]
    );
    res.status(201).json({ service: rows[0] });
  } catch (err) { next(err); }
});

router.patch('/services/:id', async (req, res, next) => {
  const allowed = ['name','description','duration_minutes','price_pence','display_order'];
  const updates = Object.entries(req.body).filter(([k]) => allowed.includes(k));
  if (!updates.length) return res.status(400).json({ error: 'Nothing to update' });
  const set = updates.map(([k], i) => `${k} = $${i + 3}`).join(', ');
  try {
    const { rows } = await query(
      `UPDATE services SET ${set} WHERE id = $1 AND tenant_id = $2 RETURNING *`,
      [req.params.id, req.tenantId, ...updates.map(([, v]) => v)]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Service not found' });
    res.json({ service: rows[0] });
  } catch (err) { next(err); }
});

router.delete('/services/:id', async (req, res, next) => {
  try {
    await query(
      'UPDATE services SET is_active = FALSE WHERE id = $1 AND tenant_id = $2',
      [req.params.id, req.tenantId]
    );
    res.json({ deleted: true });
  } catch (err) { next(err); }
});

// ---------------- SHOP HOURS ----------------

router.put('/hours', async (req, res, next) => {
  const { hours } = req.body; // [{dayOfWeek, openTime, closeTime, isClosed}, ...]
  if (!Array.isArray(hours)) return res.status(400).json({ error: 'hours must be an array' });
  try {
    for (const h of hours) {
      await query(
        `INSERT INTO shop_hours (tenant_id, day_of_week, open_time, close_time, is_closed)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (tenant_id, day_of_week)
         DO UPDATE SET open_time = $3, close_time = $4, is_closed = $5`,
        [req.tenantId, h.dayOfWeek, h.isClosed ? null : h.openTime,
         h.isClosed ? null : h.closeTime, Boolean(h.isClosed)]
      );
    }
    res.json({ updated: true });
  } catch (err) { next(err); }
});

// ---------------- BOOKINGS ----------------

router.get('/bookings', async (req, res, next) => {
  const { from, to, staffId } = req.query;
  try {
    const { rows } = await query(
      `SELECT b.*, s.name AS staff_name
       FROM bookings b JOIN staff s ON s.id = b.staff_id
       WHERE b.tenant_id = $1
         AND ($2::timestamptz IS NULL OR b.starts_at >= $2)
         AND ($3::timestamptz IS NULL OR b.starts_at < $3)
         AND ($4::uuid IS NULL OR b.staff_id = $4)
       ORDER BY b.starts_at`,
      [req.tenantId, from || null, to || null, staffId || null]
    );
    res.json({ bookings: rows });
  } catch (err) { next(err); }
});

router.patch('/bookings/:id', async (req, res, next) => {
  const { status } = req.body;
  if (!['confirmed','cancelled','completed','no_show'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }
  try {
    const { rows } = await query(
      'UPDATE bookings SET status = $1 WHERE id = $2 AND tenant_id = $3 RETURNING *',
      [status, req.params.id, req.tenantId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Booking not found' });
    res.json({ booking: rows[0] });
  } catch (err) { next(err); }
});

// ---------------- PORTFOLIO ----------------

router.post('/portfolio', async (req, res, next) => {
  const { staffId, photoUrl, caption } = req.body;
  if (!photoUrl) return res.status(400).json({ error: 'Photo is required' });
  try {
    const { rows } = await query(
      `INSERT INTO portfolio_photos (tenant_id, staff_id, photo_url, caption)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [req.tenantId, staffId || null, photoUrl, caption || null]
    );
    res.status(201).json({ photo: rows[0] });
  } catch (err) { next(err); }
});

router.delete('/portfolio/:id', async (req, res, next) => {
  try {
    await query('DELETE FROM portfolio_photos WHERE id = $1 AND tenant_id = $2',
      [req.params.id, req.tenantId]);
    res.json({ deleted: true });
  } catch (err) { next(err); }
});

// ---------------- FAQ ----------------

router.put('/faqs', async (req, res, next) => {
  const { faqs } = req.body;
  if (!Array.isArray(faqs)) return res.status(400).json({ error: 'faqs must be an array' });
  try {
    await query('DELETE FROM faqs WHERE tenant_id = $1', [req.tenantId]);
    for (const [i, f] of faqs.entries()) {
      await query(
        'INSERT INTO faqs (tenant_id, question, answer, display_order) VALUES ($1,$2,$3,$4)',
        [req.tenantId, f.question, f.answer, i]
      );
    }
    res.json({ updated: true });
  } catch (err) { next(err); }
});

// ---------------- DASHBOARD SUMMARY ----------------

router.get('/summary', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT
         COUNT(*) FILTER (WHERE starts_at::date = CURRENT_DATE
                          AND status = 'confirmed')::int AS today_count,
         COUNT(*) FILTER (WHERE starts_at >= date_trunc('week', NOW())
                          AND status IN ('confirmed','completed'))::int AS week_count,
         COALESCE(SUM(price_pence_at_booking) FILTER (
           WHERE starts_at >= date_trunc('week', NOW())
           AND status IN ('confirmed','completed')), 0)::int AS week_revenue_pence,
         COUNT(*) FILTER (WHERE status = 'no_show'
                          AND starts_at >= NOW() - INTERVAL '30 days')::int AS no_shows_30d
       FROM bookings WHERE tenant_id = $1`,
      [req.tenantId]
    );
    res.json({ summary: rows[0] });
  } catch (err) { next(err); }
});

module.exports = router;
