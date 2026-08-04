require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const authRoutes = require('./routes/auth');
const ownerRoutes = require('./routes/owner');
const staffRoutes = require('./routes/staff-portal');
const publicRoutes = require('./routes/public');

const app = express();
// Auto-setup database if tables missing
const { query } = require('./db');
const { execSync } = require('child_process');

(async () => {
  try {
    await query('SELECT 1 FROM tenants LIMIT 1');
  } catch (e) {
    console.log('Database not initialized. Running setup...');
    try {
      execSync('node db/setup.js', { stdio: 'inherit' });
    } catch (err) {
      console.error('Database setup failed:', err.message);
    }
  }
})();
// Auto-setup database if tables missing
const { query } = require('./db');
const { execSync } = require('child_process');

(async () => {
  try {
    await query('SELECT 1 FROM tenants LIMIT 1');
  } catch (e) {
    console.log('Database not initialized. Running setup...');
    try {
      execSync('node db/setup.js', { stdio: 'inherit' });
    } catch (err) {
      console.error('Database setup failed:', err.message);
    }
  }
})();

// ---------------------------------------------------------------
// UPLOAD DIRECTORIES
// Created at boot so a fresh clone never 500s on the first upload.
// ---------------------------------------------------------------
const UPLOAD_ROOT = path.join(__dirname, '..', 'public', 'uploads');
for (const kind of ['logos', 'staff', 'portfolio', 'hero']) {
  fs.mkdirSync(path.join(UPLOAD_ROOT, kind), { recursive: true });
}

// ---------------------------------------------------------------
// SECURITY HEADERS
//
// helmet's default `Cross-Origin-Resource-Policy: same-origin` blocks
// the browser from loading an <img> served by :4000 into a page served
// by :5173. In dev that is every single uploaded photo. Setting this to
// cross-origin is what makes uploads actually appear on screen.
// NEEDS TESTING: upload a logo, confirm it renders on the public page
// (a broken image icon here means this header regressed).
// ---------------------------------------------------------------
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    // The API serves JSON + static images only, never HTML, so CSP here
    // buys nothing and breaks image embedding in some browsers.
    contentSecurityPolicy: false,
  })
);

// CORS_ORIGIN accepts a comma-separated list so you can run the Vite dev
// server and a deployed frontend against the same API.
const origins = (process.env.CORS_ORIGIN || '*')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
app.use(
  cors({
    origin: origins.includes('*') ? true : origins,
    credentials: false,
  })
);

app.use(express.json({ limit: '1mb' }));

// ---------------------------------------------------------------
// STATIC UPLOADS
// DB stores a relative path ("/uploads/logos/abc.jpg"); the frontend
// prefixes it with the API base. Relative paths keep the database
// portable when the domain changes.
// ---------------------------------------------------------------
app.use(
  '/uploads',
  express.static(UPLOAD_ROOT, {
    maxAge: '7d',
    fallthrough: true,
    index: false,
    // Never let a crafted filename execute anything.
    dotfiles: 'deny',
  })
);

// Brute-force protection on login endpoints.
app.use(
  '/api/auth',
  rateLimit({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false })
);
// Stops one person spamming 500 fake bookings. Raised from 60 to 120:
// the booking flow legitimately makes several calls per step, and a
// customer flicking between days was hitting the old ceiling.
// NEEDS TESTING: click through 10+ days in the booking flow quickly and
// confirm you never see "Too many requests".
app.use(
  '/api/shop',
  rateLimit({ windowMs: 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false })
);

app.get('/health', (req, res) => res.json({ ok: true, ts: new Date().toISOString() }));

/**
 * GET /health/db — the check /health should always have been.
 *
 * /health returns 200 without touching Postgres, so a completely
 * unusable API (no tables, wrong database, Postgres down) still looks
 * "up". That is exactly how you end up with health passing and every
 * other endpoint 500ing. This one actually queries.
 */
app.get('/health/db', async (req, res) => {
  const { pool } = require('./db');
  try {
    const { rows } = await pool.query(
      `SELECT current_database() AS db,
              (SELECT COUNT(*) FROM information_schema.tables
               WHERE table_schema='public')::int AS tables,
              (SELECT COUNT(*) FROM information_schema.tables
               WHERE table_schema='public' AND table_name='tenants')::int AS has_tenants`
    );
    const r = rows[0];
    if (r.has_tenants === 0) {
      return res.status(503).json({
        ok: false,
        database: r.db,
        tables: r.tables,
        error: 'Connected, but the "tenants" table does not exist. Run: npm run db:setup',
      });
    }
    res.json({ ok: true, database: r.db, tables: r.tables });
  } catch (err) {
    console.error('[health/db]', err.code || '', err.message);
    res.status(503).json({ ok: false, code: err.code, error: err.message });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/owner', ownerRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/shop', publicRoutes);

app.use((req, res) => res.status(404).json({ error: 'Not found', path: req.originalUrl }));

// Central error handler — never leak stack traces to customers.
app.use((err, req, res, next) => {
  // multer surfaces its own error codes; translate the two a user can cause.
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'That image is too big. Maximum 5MB.' });
  }
  if (err && err.code === 'LIMIT_UNEXPECTED_FILE') {
    return res.status(400).json({ error: 'Unexpected file field.' });
  }
  // Postgres errors carry a code that says exactly what is wrong. The
  // old handler printed the object and threw the code away, so a
  // "relation does not exist" and a genuine bug looked identical in the
  // log AND identical to the caller ("Something went wrong on our end").
  const PG_HINTS = {
    '42P01': 'a table is missing — run: npm run db:setup',
    '42703': 'a column is missing — run: npm run db:setup',
    '3D000': 'that database does not exist — run: createdb <name>',
    '28P01': 'wrong username or password in DATABASE_URL',
    '42501': 'the database user lacks permission on that table',
    '23505': 'unique violation',
    '23503': 'foreign key violation',
    '23P01': 'exclusion constraint (double booking)',
    '22P02': 'invalid UUID or number in the request',
    '57P01': 'Postgres shut down the connection',
    ECONNREFUSED: 'Postgres is not running or not reachable',
  };

  const status = err.status || 500;
  if (status >= 500) {
    console.error(
      `\n[error] ${req.method} ${req.originalUrl}  code=${err.code || 'none'}  ${err.message}` +
      (PG_HINTS[err.code] ? `\n[error]   -> ${PG_HINTS[err.code]}` : '')
    );
    if (err.detail) console.error(`[error]   detail: ${err.detail}`);
    console.error(err.stack || err);
  }

  // In development, tell the caller what actually broke. A generic
  // message is right for customers in production and actively harmful
  // when you are trying to get the thing running.
  const dev = process.env.NODE_ENV !== 'production';
  res.status(status).json({
    error:
      status === 500
        ? dev
          ? `${err.message}${PG_HINTS[err.code] ? ` (${PG_HINTS[err.code]})` : ''}`
          : 'Something went wrong on our end'
        : err.message,
    ...(dev && status === 500 ? { code: err.code } : {}),
  });
});

const PORT = process.env.PORT || 4000;

// Guard rails that save an hour of confused debugging on a fresh machine.
if (!process.env.DATABASE_URL) {
  console.error('FATAL: DATABASE_URL is not set. Copy .env.example to .env first.');
  process.exit(1);
}
if (!process.env.JWT_SECRET) {
  console.error('FATAL: JWT_SECRET is not set. Any string works locally.');
  process.exit(1);
}

const server = app.listen(PORT, async () => {
  console.log(`API listening on :${PORT}`);

  // BOOT-TIME DATABASE CHECK.
  // The API used to start happily against a database with no tables in
  // it and only reveal the problem as a 500 on the first request. Now
  // it says so in the first three lines of the log.
  try {
    const { pool } = require('./db');
    const { rows } = await pool.query(
      `SELECT current_database() AS db,
              (SELECT COUNT(*) FROM information_schema.tables
               WHERE table_schema='public' AND table_name='tenants')::int AS has_tenants`
    );
    if (rows[0].has_tenants === 0) {
      console.error('');
      console.error('  ####################################################');
      console.error(`  #  Connected to "${rows[0].db}" but there are NO TABLES.`);
      console.error('  #  Every endpoint that touches data will return 500.');
      console.error('  #');
      console.error('  #  Fix:   npm run db:setup');
      console.error('  #  Check: npm run db:doctor');
      console.error('  ####################################################');
      console.error('');
    } else {
      console.log(`Database "${rows[0].db}" looks set up.`);
    }
  } catch (err) {
    console.error('');
    console.error('  ####################################################');
    console.error(`  #  CANNOT REACH POSTGRES: ${err.message}`);
    console.error('  #  Every endpoint that touches data will return 500.');
    console.error('  #');
    console.error('  #  Diagnose: npm run db:doctor');
    console.error('  ####################################################');
    console.error('');
  }
});

// Clean shutdown so `node --watch` restarts don't leave the port bound.
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => server.close(() => process.exit(0)));
}

module.exports = app;
