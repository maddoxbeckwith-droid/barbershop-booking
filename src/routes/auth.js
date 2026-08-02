const express = require('express');
const bcrypt = require('bcryptjs');
const { query } = require('../db');
const { sign } = require('../middleware/auth');

const router = express.Router();

/** POST /api/auth/owner/register — new barbershop signs up. */
router.post('/owner/register', async (req, res, next) => {
  const { email, password, shopName, slug } = req.body;
  if (!email || !password || !shopName || !slug) {
    return res.status(400).json({ error: 'All fields are required' });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters' });
  }
  if (!/^[a-z0-9-]{3,40}$/.test(slug)) {
    return res.status(400).json({ error: 'Web address can only use lowercase letters, numbers and dashes' });
  }

  try {
    const { rows: t } = await query(
      'INSERT INTO tenants (slug, shop_name) VALUES ($1,$2) RETURNING id, slug',
      [slug, shopName]
    );
    const hash = await bcrypt.hash(password, 12);
    const { rows: o } = await query(
      'INSERT INTO owners (tenant_id, email, password_hash) VALUES ($1,$2,$3) RETURNING id',
      [t[0].id, email.toLowerCase(), hash]
    );

    // Sensible default hours so a new shop is never broken on day one.
    for (let d = 0; d <= 6; d++) {
      const closed = d === 0;
      await query(
        `INSERT INTO shop_hours (tenant_id, day_of_week, open_time, close_time, is_closed)
         VALUES ($1,$2,$3,$4,$5)`,
        [t[0].id, d, closed ? null : '09:00', closed ? null : '18:00', closed]
      );
    }

    const token = sign({ sub: o[0].id, tenantId: t[0].id, role: 'owner' });
    res.status(201).json({ token, tenant: t[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'That email or web address is already taken' });
    }
    next(err);
  }
});

/** POST /api/auth/owner/login */
router.post('/owner/login', async (req, res, next) => {
  const { email, password } = req.body;
  try {
    const { rows } = await query(
      `SELECT o.id, o.password_hash, o.tenant_id, t.slug
       FROM owners o JOIN tenants t ON t.id = o.tenant_id
       WHERE o.email = $1 AND t.is_active`,
      [(email || '').toLowerCase()]
    );
    const owner = rows[0];
    // Same message either way — never reveal whether an email exists.
    const ok = owner && (await bcrypt.compare(password || '', owner.password_hash));
    if (!ok) return res.status(401).json({ error: 'Incorrect email or password' });

    const token = sign({ sub: owner.id, tenantId: owner.tenant_id, role: 'owner' });
    res.json({ token, slug: owner.slug });
  } catch (err) { next(err); }
});

/** POST /api/auth/staff/login — shared shop password. */
router.post('/staff/login', async (req, res, next) => {
  const { slug, password } = req.body;
  try {
    const { rows } = await query(
      'SELECT id, staff_password_hash FROM tenants WHERE slug = $1 AND is_active',
      [slug]
    );
    const tenant = rows[0];
    if (!tenant || !tenant.staff_password_hash) {
      return res.status(401).json({ error: 'Incorrect shop or password' });
    }
    const ok = await bcrypt.compare(password || '', tenant.staff_password_hash);
    if (!ok) return res.status(401).json({ error: 'Incorrect shop or password' });

    const token = sign({ tenantId: tenant.id, role: 'staff' }, '12h');
    res.json({ token });
  } catch (err) { next(err); }
});

module.exports = router;
