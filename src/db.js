const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

// An idle client erroring (e.g. Postgres restarted) emits on the pool.
// Without this listener Node treats it as an unhandled error and kills
// the process — the API "randomly dies overnight" bug.
pool.on('error', (err) => {
  console.error('Postgres pool error (connection will be recycled):', err.message);
});

async function query(text, params) {
  return pool.query(text, params);
}

// Use for anything that writes more than one row (e.g. creating a booking
// and logging the email together).
async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    // A failed ROLLBACK must not mask the original error.
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, withTransaction };
