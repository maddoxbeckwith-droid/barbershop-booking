const { query } = require('../db');
const { DateTime } = require('luxon');

/**
 * Email is swappable — Resend, SendGrid, Postmark all fit this shape.
 * In dev with no API key set, emails are logged to console instead of
 * sent, so you can test the whole booking flow offline.
 */

const FROM = process.env.EMAIL_FROM || 'bookings@yourdomain.com';
const API_KEY = process.env.RESEND_API_KEY;

async function deliver({ to, subject, html, replyTo, bookingId, tenantId, template }) {
  if (!API_KEY) {
    // Dev mode prints the whole body, not just the subject. A lead you
    // can't read is a lead you've lost, and "did the email work?" is not
    // answerable from a one-line log.
    console.log(
      `\n--- EMAIL (dev mode, not sent) ---\nTo: ${to}\nSubject: ${subject}\n` +
      `${html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}\n---\n`
    );
    return { dev: true };
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: FROM,
        to,
        subject,
        html,
        // Lets you hit Reply and land in the lead's inbox.
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });
    if (!res.ok) throw new Error(`Email provider returned ${res.status}: ${await res.text()}`);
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

/** Escapes user text before it goes into an HTML email body. */
function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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
      <p style="color:#666;margin-top:0">${esc(ctx.shop_name)}</p>
      <table style="width:100%;border-collapse:collapse;margin:24px 0">
        <tr><td style="padding:8px 0;color:#666">When</td><td style="padding:8px 0;text-align:right"><strong>${when}</strong></td></tr>
        <tr><td style="padding:8px 0;color:#666">Barber</td><td style="padding:8px 0;text-align:right">${esc(ctx.staff_name)}</td></tr>
        <tr><td style="padding:8px 0;color:#666">Service</td><td style="padding:8px 0;text-align:right">${esc(booking.service_name_at_booking)}</td></tr>
        <tr><td style="padding:8px 0;color:#666">Price</td><td style="padding:8px 0;text-align:right">£${price}</td></tr>
      </table>
      <p style="color:#666;font-size:14px">${esc(ctx.address_line1 || '')} ${esc(ctx.city || '')} ${esc(ctx.postcode || '')}<br>${esc(ctx.phone || '')}</p>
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
    html: `<p><strong>${esc(booking.customer_name)}</strong> booked
           ${esc(booking.service_name_at_booking)} with ${esc(ctx.staff_name)}, ${when}.</p>
           <p>${esc(booking.customer_phone || '')} · ${esc(booking.customer_email)}</p>`,
    bookingId: booking.id,
    tenantId: booking.tenant_id,
    template: 'owner_alert',
  });
}

/**
 * A barbershop filled in the landing page form.
 *
 * Goes to LEADS_EMAIL with reply_to set to the lead, so hitting Reply
 * in your inbox writes straight back to them. The row is already saved
 * before this is called — a mail failure never costs you the lead.
 */
async function sendLeadNotification(lead) {
  const to = process.env.LEADS_EMAIL;
  if (!to) {
    console.warn('[leads] LEADS_EMAIL is not set — lead saved to the database, no email sent');
    return;
  }

  const row = (label, value) =>
    value
      ? `<tr><td style="padding:8px 12px;color:#666;vertical-align:top">${label}</td>
           <td style="padding:8px 12px"><strong>${esc(value)}</strong></td></tr>`
      : '';

  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:560px;margin:0 auto;color:#1B3730">
      <p style="font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#C79B3B;margin:0">
        New lead
      </p>
      <h2 style="margin:4px 0 20px">${esc(lead.shopName)}</h2>
      <table style="width:100%;border-collapse:collapse;background:#EFEFE9;border-radius:8px">
        ${row('Owner', lead.ownerName)}
        ${row('Email', lead.email)}
        ${row('Phone', lead.phone)}
        ${row('City', lead.city)}
      </table>
      ${lead.message
        ? `<p style="margin-top:20px;padding-left:12px;border-left:3px solid #C79B3B;white-space:pre-wrap">${esc(lead.message)}</p>`
        : ''}
      <p style="margin-top:24px;font-size:13px;color:#888">
        Reply to this email to answer them directly.
      </p>
    </div>`;

  return deliver({
    to,
    replyTo: lead.email,
    // The shop name in the subject makes the inbox scannable once there
    // are twenty of these.
    subject: `New lead: ${lead.shopName}${lead.city ? ` (${lead.city})` : ''}`,
    html,
    template: 'lead_notification',
  });
}

module.exports = { sendBookingConfirmation, sendOwnerAlert, sendLeadNotification };
