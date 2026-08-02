const express = require('express');
const { query } = require('../db');
const { requireStaff } = require('../middleware/auth');

const router = express.Router();
router.use(requireStaff);

/** GET /api/staff/barbers — who works here (to pick your own diary). */
router.get('/barbers', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT id, name, photo_url FROM staff
       WHERE tenant_id = $1 AND is_active ORDER BY display_order, name`,
      [req.tenantId]
    );
    res.json({ staff: rows });
  } catch (err) { next(err); }
});

/**
 * GET /api/staff/diary?staffId=&from=&to=
 * staffId optional — omit it to see the whole shop's day.
 */
router.get('/diary', async (req, res, next) => {
  const { staffId, from, to } = req.query;
  if (!from || !to) return res.status(400).json({ error: 'from and to dates are required' });

  try {
    const { rows } = await query(
      `SELECT b.id, b.customer_name, b.customer_phone, b.customer_email,
              b.starts_at, b.ends_at, b.status, b.notes,
              b.service_name_at_booking, b.price_pence_at_booking,
              b.staff_id, s.name AS staff_name
       FROM bookings b
       JOIN staff s ON s.id = b.staff_id
       WHERE b.tenant_id = $1
         AND ($2::uuid IS NULL OR b.staff_id = $2)
         AND b.starts_at >= $3 AND b.starts_at < $4
         AND b.status IN ('confirmed','completed')
       ORDER BY b.starts_at`,
      [req.tenantId, staffId || null, from, to]
    );
    res.json({ bookings: rows });
  } catch (err) { next(err); }
});

/** PATCH /api/staff/bookings/:id/status — mark completed / no-show. */
router.patch('/bookings/:id/status', async (req, res, next) => {
  const { status } = req.body;
  if (!['completed', 'no_show', 'cancelled'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }
  try {
    const { rows } = await query(
      `UPDATE bookings SET status = $1 WHERE id = $2 AND tenant_id = $3 RETURNING id, status`,
      [status, req.params.id, req.tenantId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Booking not found' });
    res.json({ booking: rows[0] });
  } catch (err) { next(err); }
});

module.exports = router;
