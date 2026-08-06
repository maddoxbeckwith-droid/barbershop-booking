const { query } = require('../db');
const { DateTime } = require('luxon');

/* ==============================================================
   EMAIL — Gmail SMTP, Resend, or console, in that order
   ==============================================================

   THE THING THAT WILL BREAK THIS:

   EMAIL_PASSWORD must be a Google APP PASSWORD, not the password you
   log into Gmail with. Google switched off plain-password SMTP for
   consumer accounts in May 2022. Using your account password returns:

       535-5.7.8 Username and Password not accepted

   To get one:
     1. 2-Step Verification must be ON  (myaccount.google.com/security)
        — App Passwords do not exist as an option until it is
     2. myaccount.google.com/apppasswords
     3. Generate one, copy the 16 characters
     4. Paste into EMAIL_PASSWORD. Spaces are stripped automatically
        below, because Google displays it as "abcd efgh ijkl mnop" and
        pasting it verbatim is the second most common failure.

   TRANSPORT PRIORITY
     1. Gmail SMTP   — if EMAIL_USER + EMAIL_PASSWORD are set
     2. Resend HTTP  — if RESEND_API_KEY is set
     3. Console      — neither: bodies print to the log, nothing sends,
                       so the whole flow still works offline

   `npm run email:test` sends a real message and prints the exact SMTP
   error if it fails. Use that before debugging anything else.
   ============================================================== */

const EMAIL_USER = process.env.EMAIL_USER || '';
// Google shows app passwords in groups of four. Strip the spaces so a
// straight copy-paste works.
const EMAIL_PASSWORD = (process.env.EMAIL_PASSWORD || '').replace(/\s+/g, '');
const RESEND_KEY = process.env.RESEND_API_KEY || '';

const SMTP_READY = Boolean(EMAIL_USER && EMAIL_PASSWORD);

/**
 * Gmail rewrites the From header to the authenticated account anyway —
 * it will not let you send as an address you do not own. Setting
 * EMAIL_FROM to something else just means the header you set and the
 * header the recipient sees disagree, which hurts deliverability.
 * So over SMTP the sender is always EMAIL_USER.
 */
const FROM = SMTP_READY
  ? (process.env.EMAIL_FROM_NAME
      ? `${process.env.EMAIL_FROM_NAME} <${EMAIL_USER}>`
      : EMAIL_USER)
  : (process.env.EMAIL_FROM || 'bookings@yourdomain.com');

let transporter = null;
let transportError = null;

/**
 * Built once, lazily. `require` is inside the try because nodemailer is
 * a new dependency — if someone deploys without running npm install,
 * the API must still boot and serve bookings rather than crash on
 * import. Email degrades; the app does not.
 */
function getTransport() {
  if (transporter || transportError || !SMTP_READY) return transporter;
  try {
    const nodemailer = require('nodemailer');
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: Number(process.env.SMTP_PORT || 587),
      // 587 is STARTTLS: connect in plain text, then upgrade.
      // `secure: true` belongs to port 465. Setting secure:true on 587
      // hangs until it times out — a very confusing five minutes.
      secure: false,
      requireTLS: true,
      auth: { user: EMAIL_USER, pass: EMAIL_PASSWORD },
      // Without these an unreachable SMTP host hangs the request until
      // Node's default socket timeout, which is effectively forever.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
      // Reuse one connection across a burst rather than reconnecting
      // and re-authenticating per message.
      pool: true,
      maxConnections: 3,
    });
    console.log(`[email] Gmail SMTP ready as ${EMAIL_USER}`);
  } catch (err) {
    transportError = err;
    console.error(
      '[email] nodemailer is not installed — run: npm install nodemailer\n' +
      `[email]   ${err.message}`
    );
  }
  return transporter;
}

/** Called at boot from server.js. Proves the credentials before a real send. */
async function verifyEmailTransport() {
  if (!SMTP_READY) {
    return {
      mode: RESEND_KEY ? 'resend' : 'console',
      ok: true,
      detail: RESEND_KEY
        ? 'RESEND_API_KEY set — using Resend'
        : 'No email credentials — bodies will print to the log',
    };
  }
  const t = getTransport();
  if (!t) return { mode: 'smtp', ok: false, detail: 'nodemailer not installed' };
  try {
    await t.verify();
    return { mode: 'smtp', ok: true, detail: `authenticated as ${EMAIL_USER}` };
  } catch (err) {
    return { mode: 'smtp', ok: false, detail: explainSmtp(err) };
  }
}

/** Turns an SMTP failure into something you can act on. */
function explainSmtp(err) {
  const msg = String(err && err.message ? err.message : err);
  if (/535|Username and Password not accepted|BadCredentials/i.test(msg)) {
    return `${msg}
      -> EMAIL_PASSWORD must be a Google APP PASSWORD, not your account password.
         Turn on 2-Step Verification, then create one at
         myaccount.google.com/apppasswords`;
  }
  if (/534|Application-specific password required/i.test(msg)) {
    return `${msg}
      -> 2-Step Verification is on and Google wants an app password.
         myaccount.google.com/apppasswords`;
  }
  if (/ETIMEDOUT|ECONNREFUSED|ENOTFOUND|Greeting never received/i.test(msg)) {
    return `${msg}
      -> Cannot reach smtp.gmail.com:587. Some hosts block outbound SMTP.
         If Railway blocks it, use Resend instead (RESEND_API_KEY) —
         it is plain HTTPS and cannot be firewalled the same way.`;
  }
  if (/wrong version number|SSL routines/i.test(msg)) {
    return `${msg}
      -> TLS mismatch. Port 587 needs secure:false + requireTLS.
         Port 465 needs secure:true. Do not mix them.`;
  }
  if (/Daily user sending (limit|quota) exceeded|550-5.4.5/i.test(msg)) {
    return `${msg}
      -> Gmail caps a free account near 500 messages/day. Move to a
         transactional provider before this bites in production.`;
  }
  return msg;
}

/**
 * One entry point for every email in the app.
 * Returns { mode } so callers and tests can see which path was taken.
 */
async function deliver({ to, subject, html, replyTo, bookingId, tenantId, template }) {
  // ---- 1. Gmail SMTP ----
  if (SMTP_READY) {
    const t = getTransport();
    if (t) {
      try {
        const info = await t.sendMail({
          from: FROM,
          to,
          subject,
          html,
          ...(replyTo ? { replyTo } : {}),
          // Plain-text alternative. Without it Gmail and Outlook score
          // the message worse for spam, and it is what a watch shows.
          text: html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')
                    .replace(/\s+/g, ' ').trim(),
        });
        await logEmail({ tenantId, bookingId, to, template, status: 'sent' });
        console.log(`[email] sent "${subject}" -> ${to} (${info.messageId})`);
        return { mode: 'smtp', messageId: info.messageId };
      } catch (err) {
        const detail = explainSmtp(err);
        console.error(`[email] SMTP FAILED for "${subject}" -> ${to}\n[email]   ${detail}`);
        await logEmail({ tenantId, bookingId, to, template, status: 'failed', error: detail });
        throw new Error(detail);
      }
    }
  }

  // ---- 2. Resend ----
  if (RESEND_KEY) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${RESEND_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: FROM, to, subject, html,
          ...(replyTo ? { reply_to: replyTo } : {}),
        }),
      });
      if (!res.ok) throw new Error(`Email provider returned ${res.status}: ${await res.text()}`);
      await logEmail({ tenantId, bookingId, to, template, status: 'sent' });
      return { mode: 'resend', ...(await res.json()) };
    } catch (err) {
      await logEmail({ tenantId, bookingId, to, template, status: 'failed', error: err.message });
      throw err;
    }
  }

  // ---- 3. Console ----
  // The whole body, not just the subject. An email you cannot read is
  // an email you cannot verify.
  console.log(
    `\n--- EMAIL (dev mode, not sent) ---\nTo: ${to}\n` +
    `${replyTo ? `Reply-To: ${replyTo}\n` : ''}Subject: ${subject}\n` +
    `${html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}\n---\n`
  );
  return { mode: 'console', dev: true };
}

async function logEmail({ tenantId, bookingId, to, template, status, error }) {
  await query(
    `INSERT INTO email_log (tenant_id, booking_id, to_address, template, status, error)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [tenantId || null, bookingId || null, to, template, status, error ? String(error).slice(0, 2000) : null]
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
    // So a customer replying reaches the shop, not your inbox.
    replyTo: ctx.public_email || undefined,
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
    replyTo: booking.customer_email,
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
 * Goes to LEADS_EMAIL with replyTo set to the lead, so hitting Reply in
 * your inbox writes straight back to them. The row is already committed
 * before this runs — a mail failure never costs you the lead.
 */
async function sendLeadNotification(lead) {
  const to = process.env.LEADS_EMAIL || EMAIL_USER;
  if (!to) {
    console.warn('[leads] LEADS_EMAIL is not set — lead saved to the database, no email sent');
    return { mode: 'skipped' };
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
    subject: `New lead: ${lead.shopName}${lead.city ? ` (${lead.city})` : ''}`,
    html,
    template: 'lead_notification',
  });
}

/**
 * Password reset link. Awaited by the caller, unlike booking emails —
 * if this cannot be delivered there is nothing useful happening.
 */
async function sendPasswordReset({ to, shopName, link, minutes }) {
  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;color:#1B3730">
      <p style="font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#C79B3B;margin:0">
        FLOBOOKIT
      </p>
      <h2 style="margin:6px 0 8px">Reset your password</h2>
      <p style="color:#555;margin-top:0">${esc(shopName || 'Your shop')}</p>

      <p style="margin:24px 0">
        <a href="${link}"
           style="display:inline-block;background:#C79B3B;color:#1B3730;text-decoration:none;
                  padding:14px 28px;border-radius:8px;font-weight:600">
          Choose a new password
        </a>
      </p>

      <p style="font-size:14px;color:#555">
        This link works once and expires in ${minutes} minutes.
      </p>
      <p style="font-size:14px;color:#555">
        If you didn't ask for this, ignore it — your password hasn't changed.
      </p>

      <p style="font-size:12px;color:#888;margin-top:28px;word-break:break-all">
        Button not working? Paste this into your browser:<br>${esc(link)}
      </p>
    </div>`;

  return deliver({
    to,
    subject: 'Reset your FLOBOOKIT password',
    html,
    template: 'password_reset',
  });
}

module.exports = {
  sendBookingConfirmation,
  sendOwnerAlert,
  sendLeadNotification,
  sendPasswordReset,
  verifyEmailTransport,
  deliver,
  SMTP_READY,
};
