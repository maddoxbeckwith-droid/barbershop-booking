const jwt = require('jsonwebtoken');
const { query } = require('../db');

const SECRET = process.env.JWT_SECRET;

function sign(payload, expiresIn = '7d') {
  return jwt.sign(payload, SECRET, { expiresIn });
}

function bearer(req) {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : null;
}

/**
 * Owner auth. Attaches req.tenantId from the TOKEN, never from the
 * request body or a URL param. This is the whole security model of a
 * multi-tenant app — if tenant_id can be supplied by the caller,
 * customer A can read customer B's bookings.
 */
function requireOwner(req, res, next) {
  const token = bearer(req);
  if (!token) return res.status(401).json({ error: 'Not authenticated' });

  try {
    const claims = jwt.verify(token, SECRET);
    if (claims.role !== 'owner') return res.status(403).json({ error: 'Forbidden' });
    if (!claims.tenantId) return res.status(401).json({ error: 'Session expired' });
    req.tenantId = claims.tenantId;
    req.ownerId = claims.sub;
    next();
  } catch {
    return res.status(401).json({ error: 'Session expired' });
  }
}

/** Staff auth — shared password per shop, read-only diary access. */
function requireStaff(req, res, next) {
  const token = bearer(req);
  if (!token) return res.status(401).json({ error: 'Not authenticated' });

  try {
    const claims = jwt.verify(token, SECRET);
    if (!['staff', 'owner'].includes(claims.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    if (!claims.tenantId) return res.status(401).json({ error: 'Session expired' });
    req.tenantId = claims.tenantId;
    req.role = claims.role;
    next();
  } catch {
    return res.status(401).json({ error: 'Session expired' });
  }
}

/**
 * Public routes: resolve the shop from the URL slug. No auth.
 *
 * FIXED: this was an async function with no try/catch. Express 4 does
 * not catch rejected promises from middleware, so any database hiccup
 * became an unhandled rejection — the request hung forever and the
 * browser showed a blank page with no error. Now every failure path
 * returns a real HTTP status.
 */
async function resolveTenant(req, res, next) {
  const slug = (req.params.slug || '').trim().toLowerCase();

  if (!slug) return res.status(400).json({ error: 'Shop address missing from the URL' });
  // Cheap guard: rejects junk before it reaches Postgres.
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) {
    return res.status(404).json({ error: 'Shop not found' });
  }

  try {
    const { rows } = await query(
      'SELECT id, timezone FROM tenants WHERE lower(slug) = $1 AND is_active',
      [slug]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Shop not found' });
    req.tenantId = rows[0].id;
    // Cached on the request so downstream handlers don't re-query it.
    req.tenantTimezone = rows[0].timezone || 'Europe/London';
    req.tenantSlug = slug;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { sign, requireOwner, requireStaff, resolveTenant };
