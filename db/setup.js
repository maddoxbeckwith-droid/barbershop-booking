#!/usr/bin/env node
/**
 * db/setup.js — replaces `psql $DATABASE_URL -f db/schema.sql`
 *
 * THE BUG THIS FIXES (my primary suspect for the 500s):
 *
 *   "db:setup": "psql $DATABASE_URL -f db/schema.sql"
 *
 * npm does NOT load .env into the shell. dotenv only runs inside the
 * Node process, at `require('dotenv').config()` in src/server.js. So
 * when you ran `npm run db:setup`, the shell expanded `$DATABASE_URL`
 * to an EMPTY STRING, and psql fell back to its defaults: it connected
 * to a database named after your OS user and created every table there.
 *
 * The API then started, dotenv loaded DATABASE_URL properly, and it
 * connected to the `barbershop` database — which has no tables in it.
 *
 * That produces exactly the symptom set you reported:
 *   - GET /health                 -> 200  (touches no tables)
 *   - POST .../owner/register     -> 500  (relation "tenants" does not exist)
 *   - GET  /api/shop/:slug        -> 500  (same)
 *   - every authenticated call    -> 401  (no token, because register failed)
 *
 * psql is also not installed everywhere. This script uses the `pg`
 * driver you already depend on, reads .env the same way the server
 * does, prints the database it is actually talking to, and stops on
 * the first error instead of silently continuing.
 *
 * Usage:  npm run db:setup
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const url = process.env.DATABASE_URL;

if (!url) {
  console.error('\nDATABASE_URL is not set.');
  console.error('Copy .env.example to .env and fill it in:\n');
  console.error('  cp .env.example .env\n');
  process.exit(1);
}

// Print where we are actually going, without leaking the password.
function describe(connectionString) {
  try {
    const u = new URL(connectionString);
    return `${u.hostname}:${u.port || 5432}${u.pathname}`;
  } catch {
    return '(unparseable DATABASE_URL)';
  }
}

(async () => {
  const schemaPath = path.join(__dirname, 'schema.sql');
  if (!fs.existsSync(schemaPath)) {
    console.error(`Cannot find ${schemaPath}`);
    process.exit(1);
  }
  const sql = fs.readFileSync(schemaPath, 'utf8');

  const client = new Client({
    connectionString: url,
    ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
  });

  console.log(`\nApplying db/schema.sql to  ${describe(url)}\n`);

  try {
    await client.connect();
  } catch (err) {
    console.error('Could not connect to Postgres.\n');
    console.error(`  ${err.message}\n`);
    if (err.code === '3D000') {
      const dbName = (() => { try { return new URL(url).pathname.slice(1); } catch { return 'barbershop'; } })();
      console.error(`The database "${dbName}" does not exist. Create it first:\n`);
      console.error(`  createdb ${dbName}\n`);
    } else if (err.code === 'ECONNREFUSED') {
      console.error('Postgres is not running, or not on that host/port.');
      console.error('On a Mac with Homebrew:  brew services start postgresql\n');
    } else if (err.code === '28P01' || err.code === '28000') {
      console.error('The username or password in DATABASE_URL is wrong.\n');
    }
    process.exit(1);
  }

  try {
    // One transaction: either the whole schema applies or none of it
    // does. The old psql invocation had no ON_ERROR_STOP, so a single
    // failing statement left the database half-built and silent.
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('COMMIT');
    console.log('Schema applied.\n');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Schema failed to apply. Nothing was changed.\n');
    console.error(`  ${err.message}`);
    if (err.position) console.error(`  at character ${err.position}`);
    console.error('');
    if (/permission denied to create extension/i.test(err.message)) {
      console.error('Your database user cannot create extensions. Ask an admin to run:');
      console.error('  CREATE EXTENSION IF NOT EXISTS pgcrypto;');
      console.error('  CREATE EXTENSION IF NOT EXISTS btree_gist;\n');
    }
    process.exit(1);
  } finally {
    await client.end();
  }

  console.log('Now check it:  npm run db:doctor\n');
})();
