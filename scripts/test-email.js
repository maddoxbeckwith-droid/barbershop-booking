#!/usr/bin/env node
/**
 * npm run email:test
 *
 * Sends one real email and prints the exact SMTP error if it fails.
 * Run this BEFORE debugging the leads form — it isolates "is email
 * configured" from "is the form working", which are two different bugs
 * that look identical from the outside.
 *
 * Optional recipient:  npm run email:test -- someone@example.com
 */
require('dotenv').config();

const G = (s) => `\x1b[32m${s}\x1b[0m`;
const R = (s) => `\x1b[31m${s}\x1b[0m`;
const D = (s) => `\x1b[2m${s}\x1b[0m`;

(async () => {
  console.log('\n=== EMAIL TEST ===\n');

  const USER = process.env.EMAIL_USER || '';
  const PASS = (process.env.EMAIL_PASSWORD || '').replace(/\s+/g, '');
  const LEADS = process.env.LEADS_EMAIL || '';
  const to = process.argv[2] || LEADS || USER;

  console.log('Config');
  console.log(`  EMAIL_USER      ${USER || R('(not set)')}`);
  console.log(`  EMAIL_PASSWORD  ${PASS ? G(`set, ${PASS.length} chars`) : R('(not set)')}`);
  console.log(`  LEADS_EMAIL     ${LEADS || D('(not set)')}`);
  console.log(`  RESEND_API_KEY  ${process.env.RESEND_API_KEY ? 'set' : D('(not set)')}`);
  console.log(`  sending to      ${to || R('(nowhere)')}\n`);

  if (!to) {
    console.log(R('Nothing to send to. Set LEADS_EMAIL or pass an address.\n'));
    process.exit(1);
  }

  // A Google app password is exactly 16 characters. Anything else is
  // almost certainly the account password, which Gmail will refuse.
  if (USER && PASS && PASS.length !== 16) {
    console.log(R(`  WARNING: app passwords are 16 characters, yours is ${PASS.length}.`));
    console.log(D('  If this is your normal Gmail password, it will fail with 535.'));
    console.log(D('  Generate one at myaccount.google.com/apppasswords\n'));
  }

  const { verifyEmailTransport, deliver } = require('../src/services/email');

  console.log('Verifying transport…');
  const v = await verifyEmailTransport();
  if (v.ok) {
    console.log(`  ${G('OK')}  mode=${v.mode} — ${v.detail}\n`);
  } else {
    console.log(`  ${R('FAILED')}  mode=${v.mode}`);
    console.log(`  ${v.detail}\n`);
    process.exit(1);
  }

  console.log('Sending…');
  try {
    const res = await deliver({
      to,
      subject: 'Barbershop platform — email test',
      replyTo: USER || undefined,
      template: 'test',
      html: `
        <div style="font-family:system-ui,sans-serif;max-width:480px;color:#1B3730">
          <p style="font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#C79B3B">Test</p>
          <h2 style="margin:4px 0 16px">Email is working</h2>
          <p>If you're reading this, lead notifications will arrive here too.</p>
          <p style="font-size:13px;color:#888">Sent ${new Date().toISOString()}</p>
        </div>`,
    });
    console.log(`  ${G('SENT')}  via ${res.mode}${res.messageId ? ` (${res.messageId})` : ''}`);
    if (res.mode === 'console') {
      console.log(D('  Nothing actually left the machine — no credentials configured.'));
    } else {
      console.log(D('  Check the inbox. If it is not there, check spam.'));
    }
    console.log('');
    process.exit(0);
  } catch (err) {
    console.log(`  ${R('FAILED')}`);
    console.log(`  ${err.message}\n`);
    process.exit(1);
  }
})().catch((err) => {
  console.error('\nTest script crashed:', err);
  process.exit(1);
});
