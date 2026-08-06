#!/usr/bin/env node
/**
 * db/doctor.js — "why is everything returning 500?"
 *
 * Connects exactly the way src/server.js does, then checks every
 * extension, table, column and constraint the application code touches.
 * Prints one line per check and a specific command to fix each miss.
 *
 * Run this FIRST whenever the API 500s. It answers in two seconds what
 * reading a stack trace answers in ten minutes.
 *
 * Usage:  npm run db:doctor
 */
require('dotenv').config();
const { Client } = require('pg');

const G = (s) => `\x1b[32m${s}\x1b[0m`;
const R = (s) => `\x1b[31m${s}\x1b[0m`;
const D = (s) => `\x1b[2m${s}\x1b[0m`;

let problems = 0;
const ok = (m) => console.log(`  ${G('OK  ')} ${m}`);
const bad = (m, fix) => { problems++; console.log(`  ${R('MISS')} ${m}`); if (fix) console.log(D(`         fix: ${fix}`)); };

// Every table the code queries, with the columns it names explicitly.
const REQUIRED = {
  tenants: ['id','slug','shop_name','logo_url','hero_image_url','about_text','address_line1',
            'address_line2','city','postcode','phone','public_email','timezone','brand_colour',
            'instagram_url','staff_password_hash','is_active','google_place_id','is_listed'],
  leads: ['id','shop_name','owner_name','email','phone','city','message','status','source','ip','created_at'],
  password_reset_tokens: ['id','owner_id','token_hash','expires_at','used_at','requested_ip','created_at'],
  owners: ['id','tenant_id','email','password_hash'],
  staff: ['id','tenant_id','name','bio','photo_url','email','phone','display_order','is_active'],
  services: ['id','tenant_id','name','description','duration_minutes','price_pence','display_order','is_active'],
  staff_services: ['staff_id','service_id'],
  shop_hours: ['id','tenant_id','day_of_week','open_time','close_time','is_closed'],
  staff_availability: ['id','tenant_id','staff_id','day_of_week','start_time','end_time'],
  staff_time_off: ['id','tenant_id','staff_id','starts_at','ends_at'],
  bookings: ['id','tenant_id','staff_id','service_id','customer_name','customer_email','customer_phone',
             'notes','starts_at','ends_at','service_name_at_booking','price_pence_at_booking',
             'status','cancellation_token','source'],
  portfolio_photos: ['id','tenant_id','staff_id','photo_url','caption','display_order'],
  faqs: ['id','tenant_id','question','answer','display_order'],
  email_log: ['id','tenant_id','booking_id','to_address','template','status','error'],
  review_cache: ['tenant_id','payload','fetched_at'],
  custom_reviews: ['id','tenant_id','author','rating','text','photo_url',
                   'reviewed_on','display_order','is_published'],
};

(async () => {
  const url = process.env.DATABASE_URL;

  console.log('\n=== DATABASE DOCTOR ===\n');

  console.log('Environment');
  if (!url) {
    bad('DATABASE_URL is not set', 'cp .env.example .env  and fill it in');
    process.exit(1);
  }
  let target = '(unparseable)';
  let dbName = 'barbershop';
  try {
    const u = new URL(url);
    dbName = u.pathname.slice(1) || '(none)';
    target = `${u.hostname}:${u.port || 5432}/${dbName}`;
  } catch { /* leave defaults */ }
  ok(`DATABASE_URL -> ${target}`);
  process.env.JWT_SECRET ? ok('JWT_SECRET is set') : bad('JWT_SECRET is not set', 'add any long random string to .env');

  const client = new Client({
    connectionString: url,
    ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
    connectionTimeoutMillis: 5000,
  });

  console.log('\nConnection');
  try {
    await client.connect();
    const { rows } = await client.query('SELECT current_database() AS db, version() AS v');
    ok(`connected to "${rows[0].db}"`);
    console.log(D(`         ${rows[0].v.split(',')[0]}`));

    // THE CLASSIC: schema applied to one database, API pointed at another.
    if (rows[0].db !== dbName && dbName !== '(none)') {
      bad(`connected to "${rows[0].db}" but DATABASE_URL names "${dbName}"`, 'check DATABASE_URL');
    }
  } catch (err) {
    bad(`cannot connect: ${err.message}`);
    if (err.code === '3D000') console.log(D(`         fix: createdb ${dbName}`));
    if (err.code === 'ECONNREFUSED') console.log(D('         fix: brew services start postgresql'));
    if (err.code === '28P01') console.log(D('         fix: wrong username/password in DATABASE_URL'));
    console.log('\nNothing else can be checked until this connects.\n');
    process.exit(1);
  }

  console.log('\nExtensions');
  const { rows: exts } = await client.query('SELECT extname FROM pg_extension');
  const have = new Set(exts.map((e) => e.extname));
  have.has('pgcrypto')
    ? ok('pgcrypto')
    : bad('pgcrypto (gen_random_uuid)', 'CREATE EXTENSION IF NOT EXISTS pgcrypto;');
  have.has('btree_gist')
    ? ok('btree_gist')
    : bad('btree_gist — REQUIRED for double-booking protection',
          'CREATE EXTENSION IF NOT EXISTS btree_gist;  then re-run npm run db:setup');

  console.log('\nTables and columns');
  const { rows: cols } = await client.query(
    `SELECT table_name, column_name FROM information_schema.columns
     WHERE table_schema = 'public'`
  );
  const byTable = new Map();
  for (const c of cols) {
    if (!byTable.has(c.table_name)) byTable.set(c.table_name, new Set());
    byTable.get(c.table_name).add(c.column_name);
  }

  for (const [table, needed] of Object.entries(REQUIRED)) {
    const present = byTable.get(table);
    if (!present) {
      bad(`table "${table}" does not exist`, 'npm run db:setup');
      continue;
    }
    const missing = needed.filter((c) => !present.has(c));
    if (missing.length === 0) ok(`${table} (${needed.length} columns)`);
    else bad(`${table} is missing: ${missing.join(', ')}`, 'npm run db:setup');
  }

  console.log('\nConstraints');
  const { rows: cons } = await client.query(
    `SELECT conname FROM pg_constraint WHERE conname = 'no_overlapping_bookings'`
  );
  cons.length
    ? ok('no_overlapping_bookings (the exclusion constraint that prevents double-booking)')
    : bad('no_overlapping_bookings is MISSING — two customers can book the same slot',
          'the old schema.sql created btree_gist AFTER this constraint, so it silently failed. Re-run npm run db:setup with the fixed schema.');

  console.log('\nData');
  try {
    const { rows: t } = await client.query('SELECT COUNT(*)::int n FROM tenants');
    ok(`${t[0].n} shop(s) registered`);
    if (t[0].n > 0) {
      const { rows: slugs } = await client.query('SELECT slug FROM tenants ORDER BY created_at DESC LIMIT 5');
      console.log(D(`         recent slugs: ${slugs.map((s) => s.slug).join(', ')}`));
    }
  } catch (err) {
    bad(`cannot read tenants: ${err.message}`, 'npm run db:setup');
  }

  // Prove a write actually works, then undo it. A read-only role or a
  // failing default will show up here and nowhere else.
  console.log('\nWrite test');
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO tenants (slug, shop_name) VALUES ($1,$2) RETURNING id`,
      [`doctor-${Date.now()}`, 'Doctor Test']
    );
    if (rows[0]?.id) ok('can insert a tenant and generate a UUID');
    await client.query('ROLLBACK');
    ok('rolled back, nothing left behind');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    bad(`insert into tenants failed: ${err.message}`);
    if (err.code === '42P01') console.log(D('         fix: npm run db:setup'));
    if (/gen_random_uuid/.test(err.message)) console.log(D('         fix: CREATE EXTENSION IF NOT EXISTS pgcrypto;'));
  }

  await client.end();

  console.log('\n=======================');
  if (problems === 0) console.log(G('  Database is healthy.\n'));
  else console.log(R(`  ${problems} problem(s). Fix the ones above, then re-run.\n`));
  process.exit(problems === 0 ? 0 : 1);
})().catch((err) => {
  console.error('\nDoctor itself crashed:', err);
  process.exit(1);
});
