require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const authRoutes = require('./routes/auth');
const ownerRoutes = require('./routes/owner');
const staffRoutes = require('./routes/staff-portal');
const publicRoutes = require('./routes/public');

const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json({ limit: '1mb' }));

// Brute-force protection on login endpoints.
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, max: 20 }));
// Stops one person spamming 500 fake bookings.
app.use('/api/shop', rateLimit({ windowMs: 60 * 1000, max: 60 }));

app.get('/health', (req, res) => res.json({ ok: true }));

app.use('/api/auth', authRoutes);
app.use('/api/owner', ownerRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/shop', publicRoutes);

app.use((req, res) => res.status(404).json({ error: 'Not found' }));

// Central error handler — never leak stack traces to customers.
app.use((err, req, res, next) => {
  console.error(err);
  const status = err.status || 500;
  res.status(status).json({
    error: status === 500 ? 'Something went wrong on our end' : err.message,
  });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`API listening on :${PORT}`));

module.exports = app;
