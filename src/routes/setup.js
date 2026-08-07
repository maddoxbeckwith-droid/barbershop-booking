const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { pool } = require('../db');

const router = express.Router();

/* ==============================================================
   ONE-TIME DATABASE INITIALISATION
   ==============================================================

   Railway's Postgres is only reachable from inside Railway's network,
   so `npm run db:setup` can't run from your laptop. This endpoint runs
   the same schema from inside the deployed API, where the internal
   hostname does resolve.

   THIS IS A LOADED GUN. It executes DDL against production with nothing
   but a bearer token in front of it. Four things keep it safe:

   1. FAILS CLOSED. No SETUP_TOKEN in the environment means the route
      returns 404 and does nothing — it does not fall back to "open".
      A missing env var must never be what unlocks a schema endpoint.

   2. CONSTANT-TIME TOKEN COMPARE. `!==` on a secret leaks it one
      character at a time to anyone who can measure response times.

   3. IDEMPOTENT BY DESIGN. db/schema.sql is `IF NOT EXISTS` throughout
      and the constraint is wrapped in a DO block, so running it twice
      changes nothing. The pre-check below still short-circuits, but the
      safety does not depend on that check being right.

   4. ONE TRANSACTION. Either the whole schema applies or none of it
      does. A half-built database is worse than an empty one, because
      the errors it produces point everywhere except the real cause.

   DELETE SETUP_TOKEN FROM RAILWAY ONCE THE TABLES EXIST. That single
   action disables this route permanently. GET /api/setup/status will
   tell you when you're done.
   ============================================================== */

const SETUP_TOKEN = process.env.SETUP_TOKEN || '';
const ENABLED = SETUP_TOKEN.length >= 16;

// A short token is barely better than none. Say so at boot rather than
// letting someone deploy with SETUP_TOKEN=test.
if (process.env.SETUP_TOKEN && !ENABLED) {
  console.error('[setup] SETUP_TOKEN is set but shorter than 16 characters — route DISABLED.');
}

function tokenOk(req) {
  const header = req.headers.authorization || '';
  const supplied = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const a = Buffer.from(supplied);
  const b = Buffer.from(SETUP_TOKEN);
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Gate every route below. When the token isn't configured we return 404
 * rather than 401 — a 401 confirms the endpoint exists, which is free
 * reconnaissance for anyone scanning the deployment.
 */
router.use((req, res, next) => {
  if (!ENABLED) return res.status(404).json({ error: 'Not found' });
  if (!tokenOk(req)) {
    console.warn(`[setup] rejected ${req.method} ${req.originalUrl} from ${req.ip}`);
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
});

const SCHEMA_PATH = path.join(__dirname, '..', '..', 'db', 'schema.sql');

/** Which of our tables exist right now. */
async function inspect() {
  const { rows } = await pool.query(
    `SELECT current_database() AS db,
            (SELECT COUNT(*) FROM information_schema.tables
             WHERE table_schema = 'public')::int AS table_count,
            (SELECT COUNT(*) FROM information_schema.tables
             WHERE table_schema = 'public' AND table_name = 'tenants')::int AS has_tenants`
  );
  return rows[0];
}

/**
 * GET /api/setup/status — read-only. Safe to call any time.
 * Use this to confirm you're finished before deleting SETUP_TOKEN.
 */
router.get('/status', async (req, res) => {
  try {
    const info = await inspect();
    const { rows: tables } = await pool.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' ORDER BY table_name`
    );
    res.json({
      ok: true,
      database: info.db,
      initialised: info.has_tenants > 0,
      tableCount: info.table_count,
      tables: tables.map((t) => t.table_name),
      schemaFileFound: fs.existsSync(SCHEMA_PATH),
    });
  } catch (err) {
    console.error('[setup] status failed:', err.code || '', err.message);
    res.status(500).json({ ok: false, code: err.code, error: err.message });
  }
});

/**
 * POST /api/setup/init-database
 *
 * Body (optional): { "force": true } re-runs the schema even when
 * tables already exist. Harmless because the file is idempotent — it is
 * how you pick up a NEW table (custom_reviews, say) on an already
 * initialised database without opening a psql session you can't reach.
 */
router.post('/init-database', async (req, res) => {
  const force = req.body && req.body.force === true;

  let before;
  try {
    before = await inspect();
  } catch (err) {
    // Can't even read the catalogue — this is a connection problem, not
    // a schema problem, and saying so saves an hour.
    console.error('[setup] cannot reach Postgres:', err.code || '', err.message);
    return res.status(500).json({
      ok: false,
      code: err.code,
      error: `Cannot reach the database: ${err.message}`,
      hint: 'Check DATABASE_URL on Railway. Inside Railway use the INTERNAL hostname.',
    });
  }

  if (before.has_tenants > 0 && !force) {
    console.log(`[setup] already initialised — ${before.table_count} tables in "${before.db}"`);
    return res.json({
      ok: true,
      message: 'Database already initialized',
      tablesCreated: false,
      database: before.db,
      tableCount: before.table_count,
    });
  }

  if (!fs.existsSync(SCHEMA_PATH)) {
    // Happens when a build step copies only src/ into the image.
    console.error(`[setup] schema not found at ${SCHEMA_PATH}`);
    return res.status(500).json({
      ok: false,
      error: 'db/schema.sql is not present in the deployment',
      hint: 'Make sure the db/ folder is included in what Railway builds and deploys.',
      expectedPath: SCHEMA_PATH,
    });
  }

  const sql = fs.readFileSync(SCHEMA_PATH, 'utf8');
  const client = await pool.connect();

  try {
    console.log(`[setup] applying schema to "${before.db}" (force=${force})…`);
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    client.release();

    console.error('\n[setup] SCHEMA FAILED — nothing was changed');
    console.error(`[setup]   code:   ${err.code}`);
    console.error(`[setup]   message: ${err.message}`);
    if (err.detail) console.error(`[setup]   detail: ${err.detail}`);
    if (err.position) console.error(`[setup]   at character ${err.position} of schema.sql`);
    console.error(err.stack || '');

    const hints = {
      '42501': 'The database user cannot create extensions or tables. On Railway, check you are using the credentials from the Postgres service, not a restricted role.',
      '3D000': 'That database does not exist. Check the database name at the end of DATABASE_URL.',
      '28P01': 'Wrong username or password in DATABASE_URL.',
      '42P07': 'Something already exists that the schema tried to create. Re-run with {"force": true} — the file is idempotent.',
    };

    return res.status(500).json({
      ok: false,
      error: err.message,
      code: err.code,
      detail: err.detail,
      // Roughly where in the file it broke, so you don't have to guess.
      position: err.position ? Number(err.position) : undefined,
      hint: hints[err.code],
    });
  }

  try {
    const after = await inspect();
    client.release();
    console.log(`[setup] SUCCESS — "${after.db}" now has ${after.table_count} tables`);
    return res.json({
      ok: true,
      message: 'Database initialized',
      tablesCreated: true,
      database: after.db,
      tableCount: after.table_count,
      next: 'Delete SETUP_TOKEN from your Railway variables — that disables this endpoint.',
    });
  } catch (err) {
    client.release();
    // The schema committed; only the confirming read failed. Say exactly
    // that, rather than reporting a failure that did not happen.
    console.error('[setup] schema applied but the follow-up read failed:', err.message);
    return res.json({
      ok: true,
      message: 'Database initialized',
      tablesCreated: true,
      warning: `Schema committed, but re-reading the catalogue failed: ${err.message}`,
    });
  }
});

/**
 * DELETE /api/setup/shop/:slug
 *
 * Removes a tenant and everything FK-CASCADEd off it (owners, staff,
 * services, bookings, hours, portfolio photos, faqs, reviews, review
 * cache — see schema.sql) in one statement. For clearing test/demo
 * shops out of production; not exposed anywhere in the UI.
 *
 * Body must be { "confirm": "<slug>" }, exact match against the URL
 * param. This is the only thing standing between a stray request and a
 * permanently deleted shop, so it checks equality, not truthiness.
 */
router.delete('/shop/:slug', async (req, res) => {
  const { slug } = req.params;
  const confirm = req.body && req.body.confirm;

  if (confirm !== slug) {
    return res.status(400).json({
      ok: false,
      error: 'Confirmation missing or does not match',
      hint: `Send { "confirm": "${slug}" } in the request body to proceed.`,
    });
  }

  try {
    const { rows } = await pool.query(
      'DELETE FROM tenants WHERE slug = $1 RETURNING slug',
      [slug]
    );

    if (rows.length === 0) {
      return res.status(404).json({ ok: false, error: `No shop found with slug "${slug}"` });
    }

    console.log(`[setup] DELETED tenant "${slug}" and all associated data`);
    return res.json({
      ok: true,
      deleted: slug,
      message: 'Shop and all associated data permanently deleted',
    });
  } catch (err) {
    console.error(`[setup] failed to delete tenant "${slug}":`, err.code || '', err.message);
    return res.status(500).json({ ok: false, code: err.code, error: err.message });
  }
});

module.exports = router;
module.exports.setupEnabled = ENABLED;
