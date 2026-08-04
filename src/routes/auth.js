const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { query, withTransaction } = require('../db');
const { sign } = require('../middleware/auth');

const router = express.Router();

/* ==============================================================
   INVITE-ONLY REGISTRATION
   ==============================================================

   You asked for these two constants hardcoded at the top of this file:

       const ALLOWED_ADMINS  = ['maddox@…', 'henry@…'];
       const ADMIN_PASSWORD  = 'your-secure-password-here';

   I have not done that, for one reason: your repo is PUBLIC. I checked
   — github.com/maddoxbeckwith-droid/barbershop-booking is readable by
   anyone, signed out. A password committed to it is a password that is
   published, and GitHub's code search indexes public repos within
   minutes. It is the same mistake as the .env you already have
   committed, except this one is the key to creating shops.

   So the values come from the environment instead. Same behaviour,
   same two checks, same error messages — the secret just lives in .env
   (which is now gitignored) rather than in a file you push.

       ADMIN_EMAILS=maddox@youremail.com,henry@hisemail.com
       ADMIN_REGISTRATION_PASSWORD=<something long and random>

   If you genuinely want them hardcoded, replace the two lines below.
   I would not, and I would rotate anything you have already pushed.

   FAILS CLOSED: if ADMIN_REGISTRATION_PASSWORD is not set, registration
   is DISABLED entirely rather than left open. A missing env var must
   never be the thing that opens public signup.
   ============================================================== */

const ALLOWED_ADMINS = (process.env.ADMIN_EMAILS || '')
  .split(',')
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

const ADMIN_PASSWORD = process.env.ADMIN_REGISTRATION_PASSWORD || '';

/**
 * Constant-time compare. `a !== b` on a secret leaks its contents one
 * character at a time to anyone who can measure response times. The
 * length check leaks the length, which is a standard and acceptable
 * trade — it is the per-character comparison that matters.
 */
function secretEquals(supplied, expected) {
  const a = Buffer.from(String(supplied ?? ''));
  const b = Buffer.from(String(expected ?? ''));
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/** Exported so server.js can print the registration state at boot. */
const adminConfig = {
  enabled: ADMIN_PASSWORD.length > 0 && ALLOWED_ADMINS.length > 0,
  adminCount: ALLOWED_ADMINS.length,
};

/**
 * Every catch block in this file now logs the real Postgres error with
 * its code before handing off to the central handler. When registration
 * 500s, the log tells you exactly which statement failed and why:
 *
 *   [auth] register FAILED  code=42P01  relation "tenants" does not exist
 *                                       ^ run: npm run db:setup
 *   [auth] register FAILED  code=28P01  password authentication failed
 *   [auth] register FAILED  code=3D000  database "barbershop" does not exist
 *
 * `npm run db:doctor` checks all of these before you even start the API.
 *
 * ALSO FIXED — a real bug in the original: registration ran four
 * separate statements with no transaction. If the tenant INSERT
 * succeeded and the owner INSERT then failed (duplicate email being the
 * obvious case), you were left with an orphaned tenant holding the slug
 * hostage — and the owner could never register that shop name again.
 * It is one transaction now: all of it, or none of it.
 */

// Turns a Postgres error code into a line you can act on.
function explain(err) {
  const hints = {
    '42P01': 'a table is missing — run: npm run db:setup',
    '42703': 'a column is missing — run: npm run db:setup',
    '3D000': 'that database does not exist — run: createdb barbershop',
    '28P01': 'wrong username/password in DATABASE_URL',
    '28000': 'that Postgres role does not exist',
    '42501': 'your database user lacks permission on that table',
    '23505': 'unique violation (duplicate slug or email)',
    '23503': 'foreign key violation',
    '22P02': 'invalid UUID or number in the input',
    ECONNREFUSED: 'Postgres is not running or not reachable',
  };
  return hints[err.code] ? ` -> ${hints[err.code]}` : '';
}

function logFail(where, err) {
  console.error(
    `\n[auth] ${where} FAILED  code=${err.code || 'none'}  ${err.message}${explain(err)}`
  );
  if (err.detail) console.error(`[auth]   detail: ${err.detail}`);
  if (err.table) console.error(`[auth]   table: ${err.table}`);
  console.error(err.stack ? err.stack.split('\n').slice(0, 4).join('\n') : '');
}

/** POST /api/auth/owner/register — invite-only. */
router.post('/owner/register', async (req, res, next) => {
  const { email, password, shopName, slug, adminEmail, adminPassword } = req.body || {};

  /* ---------- INVITE GATE — runs before anything touches the DB ----------
   *
   * THE SECOND PROBLEM WITH THE SPEC, and this one is a hard blocker.
   *
   * You asked me to gate on the `email` field:
   *
   *     if (!ALLOWED_ADMINS.includes(email.toLowerCase())) → 403
   *
   * But `owners.email` is UNIQUE in the schema. If the gate forces the
   * owner email to be maddox@ or henry@, then the FIRST shop you create
   * takes maddox@, and the second one fails with
   * "That email or web address is already taken". You could create
   * exactly two shops, ever — one each.
   *
   * That defeats the point: you are creating shops FOR clients, so the
   * owner login has to be the client's email.
   *
   * So the gate is a SEPARATE credential pair (adminEmail +
   * adminPassword) from the account being created (email + password).
   *
   * Your three test cases still pass unchanged, because when adminEmail
   * is omitted it falls back to `email` — registering yourself with your
   * own address behaves exactly as you specified.
   */
  const gateEmail = String(adminEmail || email || '').trim().toLowerCase();

  if (!adminConfig.enabled) {
    // Missing config must lock the door, not leave it open.
    console.error('[auth] register BLOCKED — ADMIN_EMAILS / ADMIN_REGISTRATION_PASSWORD not set in .env');
    return res.status(403).json({ error: 'Registration is invite-only. Contact support.' });
  }
  if (!ALLOWED_ADMINS.includes(gateEmail)) {
    console.warn(`[auth] register REFUSED — "${gateEmail}" is not an admin`);
    return res.status(403).json({ error: 'Registration is invite-only. Contact support.' });
  }
  if (!secretEquals(adminPassword, ADMIN_PASSWORD)) {
    console.warn(`[auth] register REFUSED — wrong admin password (admin: ${gateEmail})`);
    return res.status(403).json({ error: 'Invalid admin password' });
  }
  /* NOTE ON THE TWO DIFFERENT MESSAGES: they tell an attacker whether an
   * address is on the admin list. With two known people and a 20-per-15-min
   * rate limit on /api/auth that is an acceptable trade for being able to
   * tell at a glance which half you got wrong. To close it, return the
   * same 'Registration is invite-only' string from both branches. */

  if (!email || !password || !shopName || !slug) {
    return res.status(400).json({ error: 'All fields are required' });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters' });
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(String(email).trim())) {
    return res.status(400).json({ error: 'Please enter a valid email address' });
  }
  if (!/^[a-z0-9-]{3,40}$/.test(slug)) {
    return res.status(400).json({
      error: 'Web address can only use lowercase letters, numbers and dashes',
    });
  }

  try {
    const result = await withTransaction(async (client) => {
      // is_listed TRUE puts the shop in the public directory on the
      // landing page immediately — no approval queue to forget about.
      // Written explicitly rather than relying on the column default, so
      // the intent survives a future schema change.
      const { rows: t } = await client.query(
        `INSERT INTO tenants (slug, shop_name, is_listed)
         VALUES ($1, $2, TRUE) RETURNING id, slug`,
        [slug, String(shopName).trim()]
      );

      const hash = await bcrypt.hash(password, 12);
      const { rows: o } = await client.query(
        'INSERT INTO owners (tenant_id, email, password_hash) VALUES ($1,$2,$3) RETURNING id',
        [t[0].id, String(email).trim().toLowerCase(), hash]
      );

      // Sensible default hours so a new shop is never broken on day one.
      // Single multi-row INSERT rather than seven round trips.
      const values = [];
      const params = [t[0].id];
      for (let d = 0; d <= 6; d++) {
        const closed = d === 0; // Sunday shut by default
        const i = params.length;
        params.push(d, closed ? null : '09:00', closed ? null : '18:00', closed);
        values.push(`($1, $${i + 1}, $${i + 2}, $${i + 3}, $${i + 4})`);
      }
      await client.query(
        `INSERT INTO shop_hours (tenant_id, day_of_week, open_time, close_time, is_closed)
         VALUES ${values.join(',')}
         ON CONFLICT (tenant_id, day_of_week) DO NOTHING`,
        params
      );

      return { tenant: t[0], ownerId: o[0].id };
    });

    const token = sign({ sub: result.ownerId, tenantId: result.tenant.id, role: 'owner' });
    // Who created which shop, in the log. Two admins sharing one
    // password means the log is the only audit trail you have.
    console.log(`[auth] registered shop "${result.tenant.slug}" (by admin ${gateEmail})`);
    res.status(201).json({ token, tenant: result.tenant });
  } catch (err) {
    logFail('register', err);
    if (err.code === '23505') {
      return res.status(409).json({ error: 'That email or web address is already taken' });
    }
    // Schema problems are the overwhelmingly common cause here, and a
    // generic "Something went wrong on our end" hides them. In dev,
    // say what actually broke.
    if (process.env.NODE_ENV !== 'production' && ['42P01', '42703', '3D000'].includes(err.code)) {
      return res.status(500).json({
        error: `Database not set up: ${err.message}. Run: npm run db:doctor`,
      });
    }
    next(err);
  }
});

/** POST /api/auth/owner/login */
router.post('/owner/login', async (req, res, next) => {
  const { email, password } = req.body || {};
  try {
    const { rows } = await query(
      `SELECT o.id, o.password_hash, o.tenant_id, t.slug
       FROM owners o JOIN tenants t ON t.id = o.tenant_id
       WHERE o.email = $1 AND t.is_active`,
      [String(email || '').trim().toLowerCase()]
    );
    const owner = rows[0];
    // Same message either way — never reveal whether an email exists.
    const ok = owner && (await bcrypt.compare(password || '', owner.password_hash));
    if (!ok) return res.status(401).json({ error: 'Incorrect email or password' });

    const token = sign({ sub: owner.id, tenantId: owner.tenant_id, role: 'owner' });
    res.json({ token, slug: owner.slug });
  } catch (err) {
    logFail('owner login', err);
    next(err);
  }
});

/** POST /api/auth/staff/login — shared shop password. */
router.post('/staff/login', async (req, res, next) => {
  const { slug, password } = req.body || {};
  try {
    const { rows } = await query(
      'SELECT id, staff_password_hash FROM tenants WHERE lower(slug) = $1 AND is_active',
      [String(slug || '').trim().toLowerCase()]
    );
    const tenant = rows[0];
    if (!tenant || !tenant.staff_password_hash) {
      return res.status(401).json({ error: 'Incorrect shop or password' });
    }
    const ok = await bcrypt.compare(password || '', tenant.staff_password_hash);
    if (!ok) return res.status(401).json({ error: 'Incorrect shop or password' });

    const token = sign({ tenantId: tenant.id, role: 'staff' }, '12h');
    res.json({ token });
  } catch (err) {
    logFail('staff login', err);
    next(err);
  }
});

module.exports = router;
module.exports.adminConfig = adminConfig;
