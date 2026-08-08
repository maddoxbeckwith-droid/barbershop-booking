const express = require('express');
const bcrypt = require('bcryptjs');
const { query } = require('../db');
const { requireOwner } = require('../middleware/auth');
const { uploader, putObject } = require('../middleware/upload');

const router = express.Router();
router.use(requireOwner);   // every route below is tenant-scoped by token

// ---------------- SHOP SETTINGS ----------------

router.get('/shop', async (req, res, next) => {
  try {
    const { rows } = await query('SELECT * FROM tenants WHERE id = $1', [req.tenantId]);
    if (!rows[0]) return res.status(404).json({ error: 'Shop not found' });
    const { staff_password_hash, ...shop } = rows[0];
    res.json({ shop, staffPasswordSet: Boolean(staff_password_hash) });
  } catch (err) { next(err); }
});

router.patch('/shop', async (req, res, next) => {
  const allowed = ['shop_name','logo_url','hero_image_url','about_text','address_line1',
                   'address_line2','city','postcode','phone','public_email',
                   'brand_colour','instagram_url','timezone','google_place_id'];
  // Empty strings become NULL — otherwise the public page renders a
  // stray comma where an address line used to be.
  const updates = Object.entries(req.body || {})
    .filter(([k]) => allowed.includes(k))
    .map(([k, v]) => [k, typeof v === 'string' && v.trim() === '' ? null : v]);

  if (!updates.length) return res.status(400).json({ error: 'Nothing to update' });

  const set = updates.map(([k], i) => `${k} = $${i + 2}`).join(', ');
  try {
    const { rows } = await query(
      `UPDATE tenants SET ${set} WHERE id = $1 RETURNING *`,
      [req.tenantId, ...updates.map(([, v]) => v)]
    );
    const { staff_password_hash, ...shop } = rows[0];
    res.json({ shop });
  } catch (err) { next(err); }
});

/** Set the shared staff password. */
router.put('/staff-password', async (req, res, next) => {
  const { password } = req.body || {};
  if (!password || password.length < 6) {
    return res.status(400).json({ error: 'Staff password must be at least 6 characters' });
  }
  try {
    const hash = await bcrypt.hash(password, 12);
    await query('UPDATE tenants SET staff_password_hash = $1 WHERE id = $2', [hash, req.tenantId]);
    res.json({ updated: true });
  } catch (err) { next(err); }
});

// ---------------- IMAGE UPLOADS (PHASE 2) ----------------
//
// All three endpoints take multipart/form-data with a single field
// named `file` (portfolio takes `files`, up to 10). Multer holds the
// file in memory, putObject pushes it to Supabase Storage, and the
// ABSOLUTE public URL it returns is what goes in the database and back
// to the frontend so the image shows immediately without a refetch.
//
// Local disk is deliberately not involved: Railway wipes it on every
// redeploy, which is what destroyed the original uploads.
//
// requireOwner runs before multer (router.use above), so req.tenantId is
// already populated by the time putObject builds the key.
//
// NEEDS TESTING (all four): upload an image, confirm 201 + a `url` like
// https://<project>.supabase.co/storage/v1/object/public/uploads/...,
// confirm the object exists in the bucket, and confirm it renders.

/** POST /api/owner/upload/logo — field name: file */
router.post('/upload/logo', uploader('logos').single('file'), async (req, res, next) => {
  if (!req.file) return res.status(400).json({ error: 'No image received' });
  try {
    const url = await putObject('logos', req, req.file);
    await query('UPDATE tenants SET logo_url = $1 WHERE id = $2', [url, req.tenantId]);
    res.status(201).json({ url });
  } catch (err) { next(err); }
});

/** POST /api/owner/upload/hero — field name: file */
router.post('/upload/hero', uploader('hero').single('file'), async (req, res, next) => {
  if (!req.file) return res.status(400).json({ error: 'No image received' });
  try {
    const url = await putObject('hero', req, req.file);
    await query('UPDATE tenants SET hero_image_url = $1 WHERE id = $2', [url, req.tenantId]);
    res.status(201).json({ url });
  } catch (err) { next(err); }
});

/** POST /api/owner/upload/staff/:id — field name: file */
router.post('/upload/staff/:id', uploader('staff').single('file'), async (req, res, next) => {
  if (!req.file) return res.status(400).json({ error: 'No image received' });
  try {
    const url = await putObject('staff', req, req.file);
    const { rows } = await query(
      'UPDATE staff SET photo_url = $1 WHERE id = $2 AND tenant_id = $3 RETURNING id, photo_url',
      [url, req.params.id, req.tenantId]
    );
    // Tenant check matters: without it, owner A could point owner B's
    // barber at their own upload.
    if (!rows[0]) return res.status(404).json({ error: 'Barber not found' });
    res.status(201).json({ url, staff: rows[0] });
  } catch (err) {
    if (err.code === '22P02') return res.status(404).json({ error: 'Barber not found' });
    next(err);
  }
});

/**
 * POST /api/owner/upload/portfolio — field name: files (multiple)
 * Optional text fields alongside: staffId, caption
 */
router.post('/upload/portfolio', uploader('portfolio').array('files', 10), async (req, res, next) => {
  const files = req.files || [];
  if (files.length === 0) return res.status(400).json({ error: 'No images received' });

  const staffId = req.body.staffId && req.body.staffId !== '' ? req.body.staffId : null;
  const caption = req.body.caption && req.body.caption !== '' ? req.body.caption : null;

  try {
    const created = [];
    for (const f of files) {
      const url = await putObject('portfolio', req, f);
      const { rows } = await query(
        `INSERT INTO portfolio_photos (tenant_id, staff_id, photo_url, caption)
         VALUES ($1,$2,$3,$4) RETURNING *`,
        [req.tenantId, staffId, url, caption]
      );
      created.push(rows[0]);
    }
    res.status(201).json({ photos: created });
  } catch (err) {
    if (err.code === '23503') return res.status(400).json({ error: 'That barber no longer exists' });
    next(err);
  }
});

// ---------------- STAFF ----------------

router.get('/staff', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT s.*,
        COALESCE(json_agg(json_build_object(
          'dayOfWeek', a.day_of_week, 'startTime', a.start_time, 'endTime', a.end_time
        ) ORDER BY a.day_of_week, a.start_time) FILTER (WHERE a.id IS NOT NULL), '[]') AS availability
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
  const { name, bio, photoUrl, email, phone } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Name is required' });
  try {
    const { rows } = await query(
      `INSERT INTO staff (tenant_id, name, bio, photo_url, email, phone)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [req.tenantId, String(name).trim(), bio || null, photoUrl || null, email || null, phone || null]
    );
    res.status(201).json({ staff: rows[0] });
  } catch (err) { next(err); }
});

router.patch('/staff/:id', async (req, res, next) => {
  const allowed = ['name','bio','photo_url','email','phone','display_order'];
  const updates = Object.entries(req.body || {})
    .filter(([k]) => allowed.includes(k))
    .map(([k, v]) => [k, typeof v === 'string' && v.trim() === '' ? null : v]);
  if (!updates.length) return res.status(400).json({ error: 'Nothing to update' });
  const set = updates.map(([k], i) => `${k} = $${i + 3}`).join(', ');
  try {
    const { rows } = await query(
      `UPDATE staff SET ${set} WHERE id = $1 AND tenant_id = $2 RETURNING *`,
      [req.params.id, req.tenantId, ...updates.map(([, v]) => v)]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Barber not found' });
    res.json({ staff: rows[0] });
  } catch (err) {
    if (err.code === '22P02') return res.status(404).json({ error: 'Barber not found' });
    next(err);
  }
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
    const { rows } = await query(
      'UPDATE staff SET is_active = FALSE WHERE id = $1 AND tenant_id = $2 RETURNING id',
      [req.params.id, req.tenantId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Barber not found' });
    res.json({ deleted: true });
  } catch (err) {
    if (err.code === '22P02') return res.status(404).json({ error: 'Barber not found' });
    next(err);
  }
});

/** Replace a barber's weekly rota in one call. */
router.put('/staff/:id/availability', async (req, res, next) => {
  const { availability } = req.body || {}; // [{dayOfWeek, startTime, endTime}, ...]
  if (!Array.isArray(availability)) {
    return res.status(400).json({ error: 'availability must be an array' });
  }

  // Validate BEFORE deleting. The old version deleted the rota first,
  // so one malformed row wiped a barber's whole week and left it empty.
  for (const a of availability) {
    const ok =
      Number.isInteger(a.dayOfWeek) && a.dayOfWeek >= 0 && a.dayOfWeek <= 6 &&
      /^\d{2}:\d{2}(:\d{2})?$/.test(String(a.startTime)) &&
      /^\d{2}:\d{2}(:\d{2})?$/.test(String(a.endTime)) &&
      String(a.endTime) > String(a.startTime);
    if (!ok) {
      return res.status(400).json({
        error: 'Each working day needs a start time earlier than its finish time.',
      });
    }
  }

  try {
    // Confirm the barber belongs to this tenant before touching anything.
    const { rows: owned } = await query(
      'SELECT id FROM staff WHERE id = $1 AND tenant_id = $2',
      [req.params.id, req.tenantId]
    );
    if (!owned[0]) return res.status(404).json({ error: 'Barber not found' });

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
  } catch (err) {
    if (err.code === '22P02') return res.status(404).json({ error: 'Barber not found' });
    next(err);
  }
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
  const { name, description, durationMinutes, pricePence } = req.body || {};
  if (!name || !durationMinutes || pricePence == null) {
    return res.status(400).json({ error: 'Name, duration and price are required' });
  }
  const dur = Number(durationMinutes);
  const price = Number(pricePence);
  if (!Number.isInteger(dur) || dur <= 0 || dur > 480) {
    return res.status(400).json({ error: 'Duration must be between 1 and 480 minutes' });
  }
  if (!Number.isInteger(price) || price < 0) {
    return res.status(400).json({ error: 'Price must be a whole number of pence' });
  }
  try {
    const { rows } = await query(
      `INSERT INTO services (tenant_id, name, description, duration_minutes, price_pence)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [req.tenantId, String(name).trim(), description || null, dur, price]
    );
    res.status(201).json({ service: rows[0] });
  } catch (err) { next(err); }
});

router.patch('/services/:id', async (req, res, next) => {
  const allowed = ['name','description','duration_minutes','price_pence','display_order'];
  const updates = Object.entries(req.body || {}).filter(([k]) => allowed.includes(k));
  if (!updates.length) return res.status(400).json({ error: 'Nothing to update' });
  const set = updates.map(([k], i) => `${k} = $${i + 3}`).join(', ');
  try {
    const { rows } = await query(
      `UPDATE services SET ${set} WHERE id = $1 AND tenant_id = $2 RETURNING *`,
      [req.params.id, req.tenantId, ...updates.map(([, v]) => v)]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Service not found' });
    res.json({ service: rows[0] });
  } catch (err) {
    if (err.code === '22P02') return res.status(404).json({ error: 'Service not found' });
    next(err);
  }
});

router.delete('/services/:id', async (req, res, next) => {
  try {
    const { rows } = await query(
      'UPDATE services SET is_active = FALSE WHERE id = $1 AND tenant_id = $2 RETURNING id',
      [req.params.id, req.tenantId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Service not found' });
    res.json({ deleted: true });
  } catch (err) {
    if (err.code === '22P02') return res.status(404).json({ error: 'Service not found' });
    next(err);
  }
});

// ---------------- SHOP HOURS ----------------

/**
 * GET /api/owner/hours — NEW.
 * HoursManager used to read hours from the PUBLIC endpoint, which meant
 * a logged-in owner's settings screen depended on the public rate limit
 * and on the shop being is_active. Owner screens now read owner data.
 */
router.get('/hours', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT day_of_week, open_time, close_time, is_closed
       FROM shop_hours WHERE tenant_id = $1 ORDER BY day_of_week`,
      [req.tenantId]
    );
    res.json({ hours: rows });
  } catch (err) { next(err); }
});

router.put('/hours', async (req, res, next) => {
  const { hours } = req.body || {}; // [{dayOfWeek, openTime, closeTime, isClosed}, ...]
  if (!Array.isArray(hours)) return res.status(400).json({ error: 'hours must be an array' });

  for (const h of hours) {
    if (!Number.isInteger(h.dayOfWeek) || h.dayOfWeek < 0 || h.dayOfWeek > 6) {
      return res.status(400).json({ error: 'Invalid day' });
    }
    if (!h.isClosed && !(String(h.closeTime) > String(h.openTime))) {
      // The DB CHECK constraint would reject this anyway, but with a
      // Postgres error string no barbershop owner can act on.
      return res.status(400).json({ error: 'Closing time must be after opening time' });
    }
  }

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
  } catch (err) {
    if (err.code === '22P02') return res.status(400).json({ error: 'Invalid date or barber filter' });
    next(err);
  }
});

router.patch('/bookings/:id', async (req, res, next) => {
  const { status } = req.body || {};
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
  } catch (err) {
    // Re-confirming a cancelled booking can collide with a slot that was
    // resold in the meantime. The exclusion constraint catches it.
    if (err.code === '23P01') {
      return res.status(409).json({ error: 'That slot has already been rebooked.' });
    }
    if (err.code === '22P02') return res.status(404).json({ error: 'Booking not found' });
    next(err);
  }
});

// ---------------- PORTFOLIO ----------------

/** GET /api/owner/portfolio — NEW, so settings doesn't read the public API. */
router.get('/portfolio', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT id, staff_id, photo_url, caption, display_order
       FROM portfolio_photos WHERE tenant_id = $1
       ORDER BY display_order, created_at DESC`,
      [req.tenantId]
    );
    res.json({ portfolio: rows });
  } catch (err) { next(err); }
});

/** Kept for pasting an external image URL. Uploads use /upload/portfolio. */
router.post('/portfolio', async (req, res, next) => {
  const { staffId, photoUrl, caption } = req.body || {};
  if (!photoUrl) return res.status(400).json({ error: 'Photo is required' });
  try {
    const { rows } = await query(
      `INSERT INTO portfolio_photos (tenant_id, staff_id, photo_url, caption)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [req.tenantId, staffId || null, photoUrl, caption || null]
    );
    res.status(201).json({ photo: rows[0] });
  } catch (err) {
    if (err.code === '22P02' || err.code === '23503') {
      return res.status(400).json({ error: 'That barber no longer exists' });
    }
    next(err);
  }
});

router.delete('/portfolio/:id', async (req, res, next) => {
  try {
    // NOTE: the file itself is left on disk. Deleting it here would
    // break any browser cache or email still pointing at it, and disk is
    // cheap. Add a sweeper later if it ever matters.
    const { rows } = await query(
      'DELETE FROM portfolio_photos WHERE id = $1 AND tenant_id = $2 RETURNING id',
      [req.params.id, req.tenantId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Photo not found' });
    res.json({ deleted: true });
  } catch (err) {
    if (err.code === '22P02') return res.status(404).json({ error: 'Photo not found' });
    next(err);
  }
});

// ---------------- FAQ ----------------

/** GET /api/owner/faqs — NEW, same reason as /hours and /portfolio. */
router.get('/faqs', async (req, res, next) => {
  try {
    const { rows } = await query(
      'SELECT id, question, answer, display_order FROM faqs WHERE tenant_id = $1 ORDER BY display_order',
      [req.tenantId]
    );
    res.json({ faqs: rows });
  } catch (err) { next(err); }
});

router.put('/faqs', async (req, res, next) => {
  const { faqs } = req.body || {};
  if (!Array.isArray(faqs)) return res.status(400).json({ error: 'faqs must be an array' });

  // Drop blank rows rather than saving empty accordions to the website.
  const clean = faqs
    .map((f) => ({ question: String(f.question || '').trim(), answer: String(f.answer || '').trim() }))
    .filter((f) => f.question && f.answer);

  try {
    await query('DELETE FROM faqs WHERE tenant_id = $1', [req.tenantId]);
    for (const [i, f] of clean.entries()) {
      await query(
        'INSERT INTO faqs (tenant_id, question, answer, display_order) VALUES ($1,$2,$3,$4)',
        [req.tenantId, f.question, f.answer, i]
      );
    }
    res.json({ updated: true, saved: clean.length });
  } catch (err) { next(err); }
});

// ---------------- CUSTOM REVIEWS ----------------
//
// Owner-written reviews, shown in the carousel on the public page.
// Stored in `custom_reviews`, NOT `review_cache` — see the comment in
// db/schema.sql for why (the Google cache is overwritten every 24h and
// would eat them).
//
// NEEDS TESTING: add three reviews, reload the public page, confirm the
// carousel shows all three and survives a refresh.

const RATING_OK = (r) => Number.isInteger(Number(r)) && Number(r) >= 1 && Number(r) <= 5;

/** GET /api/owner/reviews */
router.get('/reviews', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT id, author, rating, text, photo_url, reviewed_on,
              display_order, is_published, created_at
       FROM custom_reviews WHERE tenant_id = $1
       ORDER BY display_order, created_at DESC`,
      [req.tenantId]
    );
    res.json({ reviews: rows });
  } catch (err) {
    if (err.code === '42P01') {
      return res.status(500).json({
        error: 'The custom_reviews table is missing. Run: npm run db:setup',
      });
    }
    next(err);
  }
});

/** POST /api/owner/reviews */
router.post('/reviews', async (req, res, next) => {
  const { author, rating, text, photoUrl, reviewedOn } = req.body || {};

  if (!author || !String(author).trim()) {
    return res.status(400).json({ error: 'Who left the review?' });
  }
  if (!RATING_OK(rating)) {
    return res.status(400).json({ error: 'Rating must be a whole number from 1 to 5' });
  }
  const body = String(text || '').trim();
  if (body.length < 10) {
    return res.status(400).json({ error: 'The review is too short — write at least 10 characters' });
  }
  if (body.length > 400) {
    return res.status(400).json({ error: 'Keep reviews under 400 characters so the card stays readable' });
  }

  try {
    // New reviews go to the front of the carousel. COALESCE handles the
    // very first row, where MIN() is NULL.
    const { rows } = await query(
      `INSERT INTO custom_reviews (tenant_id, author, rating, text, photo_url, reviewed_on, display_order)
       VALUES ($1,$2,$3,$4,$5,$6,
               COALESCE((SELECT MIN(display_order) - 1 FROM custom_reviews WHERE tenant_id = $1), 0))
       RETURNING *`,
      [req.tenantId, String(author).trim().slice(0, 80), Number(rating), body,
       photoUrl || null, reviewedOn || null]
    );
    res.status(201).json({ review: rows[0] });
  } catch (err) {
    if (err.code === '42P01') {
      return res.status(500).json({
        error: 'The custom_reviews table is missing. Run: npm run db:setup',
      });
    }
    if (err.code === '22007' || err.code === '22008') {
      return res.status(400).json({ error: 'That date is not valid — use YYYY-MM-DD' });
    }
    next(err);
  }
});

/** PUT /api/owner/reviews/:id */
router.put('/reviews/:id', async (req, res, next) => {
  const { author, rating, text, photoUrl, reviewedOn, isPublished } = req.body || {};

  if (author !== undefined && !String(author).trim()) {
    return res.status(400).json({ error: 'Who left the review?' });
  }
  if (rating !== undefined && !RATING_OK(rating)) {
    return res.status(400).json({ error: 'Rating must be a whole number from 1 to 5' });
  }
  if (text !== undefined) {
    const body = String(text).trim();
    if (body.length < 10) return res.status(400).json({ error: 'The review is too short' });
    if (body.length > 400) return res.status(400).json({ error: 'Keep reviews under 400 characters' });
  }

  // Only the fields actually sent are written, so a partial edit from
  // the dashboard can't blank out the other columns.
  const map = {
    author: author === undefined ? undefined : String(author).trim().slice(0, 80),
    rating: rating === undefined ? undefined : Number(rating),
    text: text === undefined ? undefined : String(text).trim(),
    photo_url: photoUrl === undefined ? undefined : (photoUrl || null),
    reviewed_on: reviewedOn === undefined ? undefined : (reviewedOn || null),
    is_published: isPublished === undefined ? undefined : Boolean(isPublished),
  };
  const updates = Object.entries(map).filter(([, v]) => v !== undefined);
  if (!updates.length) return res.status(400).json({ error: 'Nothing to update' });

  const set = updates.map(([k], i) => `${k} = $${i + 3}`).join(', ');
  try {
    const { rows } = await query(
      `UPDATE custom_reviews SET ${set}
       WHERE id = $1 AND tenant_id = $2 RETURNING *`,
      [req.params.id, req.tenantId, ...updates.map(([, v]) => v)]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Review not found' });
    res.json({ review: rows[0] });
  } catch (err) {
    if (err.code === '22P02') return res.status(404).json({ error: 'Review not found' });
    next(err);
  }
});

/** DELETE /api/owner/reviews/:id */
router.delete('/reviews/:id', async (req, res, next) => {
  try {
    const { rows } = await query(
      'DELETE FROM custom_reviews WHERE id = $1 AND tenant_id = $2 RETURNING id',
      [req.params.id, req.tenantId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Review not found' });
    res.json({ deleted: true });
  } catch (err) {
    if (err.code === '22P02') return res.status(404).json({ error: 'Review not found' });
    next(err);
  }
});

/**
 * PUT /api/owner/reviews/order — drag-to-reorder support.
 * Body: { ids: [id, id, ...] } in the order they should appear.
 */
router.put('/reviews-order', async (req, res, next) => {
  const { ids } = req.body || {};
  if (!Array.isArray(ids)) return res.status(400).json({ error: 'ids must be an array' });
  try {
    for (const [i, id] of ids.entries()) {
      await query(
        'UPDATE custom_reviews SET display_order = $1 WHERE id = $2 AND tenant_id = $3',
        [i, id, req.tenantId]
      );
    }
    res.json({ updated: true });
  } catch (err) {
    if (err.code === '22P02') return res.status(400).json({ error: 'Invalid review id' });
    next(err);
  }
});

// ---------------- ANALYTICS ----------------

/**
 * GET /api/owner/analytics
 *
 * Everything the analytics page needs, in one round trip.
 *
 * Two decisions worth knowing:
 *
 * 1. REVENUE COUNTS 'completed' AND 'confirmed', NEVER 'cancelled' OR
 *    'no_show'. Counting a no-show as revenue makes the number a lie,
 *    and the first time an owner reconciles it against their till they
 *    stop trusting the whole page.
 *
 * 2. DAY AND HOUR ARE COMPUTED IN THE SHOP'S TIMEZONE
 *    (`AT TIME ZONE t.timezone`), not the server's. A UK shop on a UTC
 *    server looks fine until BST, at which point every 09:00 booking
 *    reports as 08:00 and "busiest hour" is an hour out all summer.
 *
 * NEEDS TESTING: compare total_pence here against the sum of a week in
 * the diary. They must agree exactly.
 */
router.get('/analytics', async (req, res, next) => {
  const EARNED = `b.status IN ('confirmed','completed')`;

  try {
    const [totals, byStaff, byService, byDay, byHour, monthly] = await Promise.all([
      query(
        `SELECT
           COALESCE(SUM(price_pence_at_booking) FILTER (WHERE status IN ('confirmed','completed')),0)::int AS total_pence,
           COUNT(*) FILTER (WHERE status IN ('confirmed','completed'))::int AS earning_bookings,
           COUNT(*)::int                                            AS total,
           COUNT(*) FILTER (WHERE status = 'completed')::int        AS completed,
           COUNT(*) FILTER (WHERE status = 'cancelled')::int        AS cancelled,
           COUNT(*) FILTER (WHERE status = 'no_show')::int          AS no_show,
           COUNT(*) FILTER (WHERE status = 'confirmed' AND starts_at > NOW())::int AS upcoming
         FROM bookings WHERE tenant_id = $1`,
        [req.tenantId]
      ),
      query(
        `SELECT s.id AS staff_id, s.name AS staff_name,
                COUNT(b.id)::int AS bookings,
                COALESCE(SUM(b.price_pence_at_booking),0)::int AS revenue_pence
         FROM staff s
         LEFT JOIN bookings b ON b.staff_id = s.id AND ${EARNED}
         WHERE s.tenant_id = $1 AND s.is_active
         GROUP BY s.id, s.name
         ORDER BY revenue_pence DESC, s.name`,
        [req.tenantId]
      ),
      // Grouped on the SNAPSHOT name, not services.name — a service
      // renamed last month must not silently absorb the old one's
      // history, and a deleted service must still show its takings.
      query(
        `SELECT b.service_name_at_booking AS service_name,
                MIN(b.service_id::text) AS service_id,
                COUNT(*)::int AS bookings,
                COALESCE(SUM(b.price_pence_at_booking),0)::int AS revenue_pence
         FROM bookings b
         WHERE b.tenant_id = $1 AND ${EARNED}
         GROUP BY b.service_name_at_booking
         ORDER BY revenue_pence DESC`,
        [req.tenantId]
      ),
      query(
        `SELECT EXTRACT(DOW FROM b.starts_at AT TIME ZONE t.timezone)::int AS dow,
                COUNT(*)::int AS bookings
         FROM bookings b JOIN tenants t ON t.id = b.tenant_id
         WHERE b.tenant_id = $1 AND ${EARNED}
         GROUP BY dow ORDER BY bookings DESC`,
        [req.tenantId]
      ),
      query(
        `SELECT EXTRACT(HOUR FROM b.starts_at AT TIME ZONE t.timezone)::int AS hour,
                COUNT(*)::int AS bookings
         FROM bookings b JOIN tenants t ON t.id = b.tenant_id
         WHERE b.tenant_id = $1 AND ${EARNED}
         GROUP BY hour ORDER BY bookings DESC`,
        [req.tenantId]
      ),
      // Last 12 months. generate_series so a month with no bookings is
      // a zero on the chart rather than a gap the line jumps over.
      query(
        `WITH months AS (
           SELECT generate_series(
             date_trunc('month', NOW()) - INTERVAL '11 months',
             date_trunc('month', NOW()),
             INTERVAL '1 month'
           ) AS m
         )
         SELECT to_char(months.m, 'Mon')     AS month,
                to_char(months.m, 'YYYY-MM') AS month_key,
                COALESCE(SUM(b.price_pence_at_booking),0)::int AS revenue_pence,
                COUNT(b.id)::int AS bookings
         FROM months
         LEFT JOIN bookings b
           ON date_trunc('month', b.starts_at) = months.m
          AND b.tenant_id = $1 AND ${EARNED}
         GROUP BY months.m ORDER BY months.m`,
        [req.tenantId]
      ),
    ]);

    const t = totals.rows[0];
    const DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    const topDay = byDay.rows[0];
    const topHour = byHour.rows[0];

    res.json({
      period: 'all-time',
      revenue: {
        total_pence: t.total_pence,
        bookings: t.earning_bookings,
        // Integer division on purpose — prices are pence, and a
        // fractional penny in an average is how rounding bugs start.
        average_per_booking: t.earning_bookings
          ? Math.round(t.total_pence / t.earning_bookings)
          : 0,
      },
      bookings: {
        total: t.total,
        completed: t.completed,
        cancelled: t.cancelled,
        no_show: t.no_show,
        upcoming: t.upcoming,
      },
      staff: byStaff.rows,
      services: byService.rows,
      busiest_day: topDay ? DAYS[topDay.dow] : null,
      busiest_hour: topHour
        ? `${String(topHour.hour).padStart(2, '0')}:00-${String((topHour.hour + 1) % 24).padStart(2, '0')}:00`
        : null,
      by_day: byDay.rows.map((r) => ({ day: DAYS[r.dow], bookings: r.bookings })),
      by_hour: byHour.rows.map((r) => ({ hour: r.hour, bookings: r.bookings })),
      monthly_trend: monthly.rows,
    });
  } catch (err) { next(err); }
});

// ---------------- DASHBOARD SUMMARY ----------------

router.get('/summary', async (req, res, next) => {
  try {
    // date_trunc('week') is Monday-based in Postgres, which matches how
    // a shop thinks about "this week". CURRENT_DATE is the SERVER's
    // date; for a UK shop on a UK/UTC server that is right. If you ever
    // host outside the shop's timezone, switch these to
    // (starts_at AT TIME ZONE t.timezone)::date.
    // NEEDS TESTING: book something for today, confirm today_count = 1.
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
