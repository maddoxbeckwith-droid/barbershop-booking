const express = require('express');
const rateLimit = require('express-rate-limit');
const { query } = require('../db');
const { sendLeadNotification } = require('../services/email');

const router = express.Router();

/* ==============================================================
   PUBLIC DIRECTORY + LEADS
   ==============================================================

   You asked for these in src/routes/public.js. They can't live there:
   that router starts with

       router.use('/:slug', resolveTenant);

   and is mounted at /api/shop, so anything added to it becomes
   /api/shop/<something> and gets tenant-resolved first. `/api/shops`
   isn't tenant-scoped and `/api/leads` isn't a shop at all.

   Separate file, mounted at /api. Nothing else changes.
   ============================================================== */

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;

/**
 * GET /api/shops — the landing page directory.
 *
 * Every shop with is_listed AND is_active, newest first, with a live
 * barber count. A shop appears here the moment it registers: is_listed
 * defaults TRUE, so there is no approval queue to forget about.
 *
 * The count is a LEFT JOIN, not a subquery per row — a shop with no
 * barbers yet must still appear (as "Setting up"), not vanish.
 *
 * NEEDS TESTING: register a shop, reload the landing page, confirm it
 * is there without touching the database.
 */
router.get('/shops', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT t.slug,
              t.shop_name          AS name,
              t.address_line1      AS address,
              t.city,
              t.postcode,
              t.logo_url,
              t.hero_image_url,
              t.about_text,
              COUNT(s.id) FILTER (WHERE s.is_active)::int AS barber_count
       FROM tenants t
       LEFT JOIN staff s ON s.tenant_id = t.id
       WHERE t.is_active AND t.is_listed
       GROUP BY t.id
       ORDER BY t.created_at DESC`
    );
    // Short cache: the directory changes when someone signs up, which is
    // rare, and this endpoint is the landing page's only blocking call.
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ shops: rows });
  } catch (err) {
    if (err.code === '42703') {
      // is_listed missing — old database, new code.
      console.error('[directory] tenants.is_listed does not exist — run: npm run db:setup');
      return res.status(500).json({
        error: 'Directory not available yet. Run: npm run db:setup',
      });
    }
    next(err);
  }
});

/**
 * POST /api/leads — a barbershop asking to join.
 *
 * This is an unauthenticated, public write endpoint, which means bots
 * WILL find it. Three cheap defences, in order of how much they catch:
 *
 *   1. rate limit — 5 submissions per IP per hour
 *   2. honeypot — a hidden `website` field. Humans never see it; most
 *      scrapers fill every input they find. Silently return success so
 *      the bot doesn't learn to retry.
 *   3. length caps — with readable errors, not a 500 from the DB
 *
 * NEEDS TESTING: submit the form, confirm the row lands in `leads` AND
 * the email arrives (or prints to the console in dev).
 */
const leadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "You've already sent us a few. We'll be in touch shortly." },
});

router.post('/leads', leadLimiter, async (req, res, next) => {
  const { shopName, ownerName, email, phone, city, message, website } = req.body || {};

  // Honeypot. A filled hidden field means a bot: 200 and drop it, so it
  // has no signal to adapt against.
  if (website) {
    console.log('[leads] honeypot triggered, discarded');
    return res.json({ ok: true, message: "Thanks! We'll be in touch." });
  }

  const clean = (v, max) => String(v ?? '').trim().slice(0, max);
  const s = {
    shopName: clean(shopName, 200),
    ownerName: clean(ownerName, 200),
    email: clean(email, 200).toLowerCase(),
    phone: clean(phone, 40) || null,
    city: clean(city, 200) || null,
    message: clean(message, 2000) || null,
  };

  if (!s.shopName) return res.status(400).json({ error: "What's the shop called?" });
  if (!s.ownerName) return res.status(400).json({ error: "What's your name?" });
  if (!s.email) return res.status(400).json({ error: 'We need an email to reply to' });
  if (!EMAIL_RE.test(s.email)) {
    return res.status(400).json({ error: "That email doesn't look right — check the format" });
  }

  try {
    const { rows } = await query(
      `INSERT INTO leads (shop_name, owner_name, email, phone, city, message, source, ip)
       VALUES ($1,$2,$3,$4,$5,$6,'landing',$7)
       RETURNING id, created_at`,
      [s.shopName, s.ownerName, s.email, s.phone, s.city, s.message, req.ip || null]
    );

    console.log(`[leads] NEW LEAD  ${s.shopName} — ${s.ownerName} <${s.email}> ${s.city || ''}`);

    // The row is committed. A failing mail provider must not lose the
    // lead or show the person an error — the data is already safe.
    sendLeadNotification({ ...s, id: rows[0].id, createdAt: rows[0].created_at })
      .catch((e) => console.error('[leads] notification email failed:', e.message));

    res.status(201).json({ ok: true, message: "Thanks! We'll be in touch." });
  } catch (err) {
    if (err.code === '42P01') {
      console.error('[leads] the leads table does not exist — run: npm run db:setup');
      return res.status(500).json({
        error: "Something went wrong on our end. Email us directly and we'll sort it.",
      });
    }
    next(err);
  }
});

module.exports = router;
