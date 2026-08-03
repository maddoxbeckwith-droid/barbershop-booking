const express = require('express');
const bcrypt = require('bcryptjs');
const { query, withTransaction } = require('../db');
const { sign } = require('../middleware/auth');

const router = express.Router();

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

/** POST /api/auth/owner/register — new barbershop signs up. */
router.post('/owner/register', async (req, res, next) => {
  const { email, password, shopName, slug } = req.body || {};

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
      const { rows: t } = await client.query(
        'INSERT INTO tenants (slug, shop_name) VALUES ($1,$2) RETURNING id, slug',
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
    console.log(`[auth] registered shop "${result.tenant.slug}"`);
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
