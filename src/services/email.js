const { query } = require('../db');
const { DateTime } = require('luxon');

/**
 * Email is swappable — Resend, SendGrid, Postmark all fit this shape.
 * In dev with no API key set, emails are logged to console instead of
 * sent, so you can test the whole booking flow offline.
 */

const FROM = process.env.EMAIL_FROM || 'bookings@yourdomain.com';
const API_KEY = process.env.RESEND_API_KEY;

async function deliver({ to, subject, html, bookingId, tenantId, template }) {
  if (!API_KEY) {
    console.log(`\n--- EMAIL (dev mode, not sent) ---\nTo: ${to}\nSubject: ${subject}\n`);
    return { dev: true };
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to, subject, html }),
    });
    if (!res.ok) throw new Error(`Email provider returned ${res.status}`);
    await logEmail({ tenantId, bookingId, to, template, status: 'sent' });
    return await res.json();
  } catch (err) {
    await logEmail({ tenantId, bookingId, to, template, status: 'failed', error: err.message });
    throw err;
  }
}

async function logEmail({ tenantId, bookingId, to, template, status, error }) {
  await query(
    `INSERT INTO email_log (tenant_id, booking_id, to_address, template, status, error)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [tenantId || null, bookingId || null, to, template, status, error || null]
  ).catch(() => {});
}

async function loadContext(booking) {
  const { rows } = await query(
    `SELECT t.shop_name, t.slug, t.phone, t.timezone, t.address_line1, t.city,
            t.postcode, t.public_email, s.name AS staff_name
     FROM tenants t
     JOIN staff s ON s.id = $2
     WHERE t.id = $1`,
    [booking.tenant_id, booking.staff_id]
  );
  return rows[0];
}

async function sendBookingConfirmation(booking) {
  const ctx = await loadContext(booking);
  const when = DateTime.fromJSDate(booking.starts_at)
    .setZone(ctx.timezone)
    .toFormat("cccc d LLLL 'at' HH:mm");
  const price = (booking.price_pence_at_booking / 100).toFixed(2);
  const cancelUrl = `${process.env.PUBLIC_URL}/shop/${ctx.slug}/booking/${booking.cancellation_token}`;

  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;color:#111">
      <h2 style="margin-bottom:4px">You're booked in</h2>
      <p style="color:#666;margin-top:0">${ctx.shop_name}</p>
      <table style="width:100%;border-collapse:collapse;margin:24px 0">
        <tr><td style="padding:8px 0;color:#666">When</td><td style="padding:8px 0;text-align:right"><strong>${when}</strong></td></tr>
        <tr><td style="padding:8px 0;color:#666">Barber</td><td style="padding:8px 0;text-align:right">${ctx.staff_name}</td></tr>
        <tr><td style="padding:8px 0;color:#666">Service</td><td style="padding:8px 0;text-align:right">${booking.service_name_at_booking}</td></tr>
        <tr><td style="padding:8px 0;color:#666">Price</td><td style="padding:8px 0;text-align:right">£${price}</td></tr>
      </table>
      <p style="color:#666;font-size:14px">${ctx.address_line1 || ''} ${ctx.city || ''} ${ctx.postcode || ''}<br>${ctx.phone || ''}</p>
      <p style="font-size:14px">Can't make it? <a href="${cancelUrl}">Cancel or reschedule here</a> — please give us as much notice as you can.</p>
    </div>`;

  return deliver({
    to: booking.customer_email,
    subject: `Booking confirmed — ${ctx.shop_name}, ${when}`,
    html,
    bookingId: booking.id,
    tenantId: booking.tenant_id,
    template: 'booking_confirmation',
  });
}

async function sendOwnerAlert(booking) {
  const ctx = await loadContext(booking);
  if (!ctx.public_email) return;
  const when = DateTime.fromJSDate(booking.starts_at)
    .setZone(ctx.timezone).toFormat("cccc d LLL 'at' HH:mm");

  return deliver({
    to: ctx.public_email,
    subject: `New booking: ${booking.customer_name} — ${when}`,
    html: `<p><strong>${booking.customer_name}</strong> booked
           ${booking.service_name_at_booking} with ${ctx.staff_name}, ${when}.</p>
           <p>${booking.customer_phone || ''} · ${booking.customer_email}</p>`,
    bookingId: booking.id,
    tenantId: booking.tenant_id,
    template: 'owner_alert',
  });
}

module.exports = { sendBookingConfirmation, sendOwnerAlert };
