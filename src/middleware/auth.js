const jwt = require('jsonwebtoken');
const { query } = require('../db');

const SECRET = process.env.JWT_SECRET;

function sign(payload, expiresIn = '7d') {
  return jwt.sign(payload, SECRET, { expiresIn });
}

/**
 * Owner auth. Attaches req.tenantId from the TOKEN, never from the
 * request body or a URL param. This is the whole security model of a
 * multi-tenant app — if tenant_id can be supplied by the caller,
 * customer A can read customer B's bookings.
 */
function requireOwner(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Not authenticated' });

  try {
    const claims = jwt.verify(token, SECRET);
    if (claims.role !== 'owner') return res.status(403).json({ error: 'Forbidden' });
    req.tenantId = claims.tenantId;
    req.ownerId = claims.sub;
    next();
  } catch {
    return res.status(401).json({ error: 'Session expired' });
  }
}

/** Staff auth — shared password per shop, read-only diary access. */
function requireStaff(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Not authenticated' });

  try {
    const claims = jwt.verify(token, SECRET);
    if (!['staff', 'owner'].includes(claims.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    req.tenantId = claims.tenantId;
    req.role = claims.role;
    next();
  } catch {
    return res.status(401).json({ error: 'Session expired' });
  }
}

/** Public routes: resolve the shop from the URL slug. No auth. */
async function resolveTenant(req, res, next) {
  const { slug } = req.params;
  const { rows } = await query(
    'SELECT id FROM tenants WHERE slug = $1 AND is_active',
    [slug]
  );
  if (!rows[0]) return res.status(404).json({ error: 'Shop not found' });
  req.tenantId = rows[0].id;
  next();
}

module.exports = { sign, requireOwner, requireStaff, resolveTenant };
