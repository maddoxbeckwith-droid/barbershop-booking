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
  console.error(err);
  const status = err.status || 500;
  res.status(status).json({
    error: status === 500 ? 'Something went wrong on our end' : err.message,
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

const server = app.listen(PORT, () => console.log(`API listening on :${PORT}`));

// Clean shutdown so `node --watch` restarts don't leave the port bound.
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => server.close(() => process.exit(0)));
}

module.exports = app;
