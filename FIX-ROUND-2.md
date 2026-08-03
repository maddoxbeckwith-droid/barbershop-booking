# Round 2 — the 39 failures

## Do this first (60 seconds)

```bash
cd ~/Desktop/barbershop
# copy this drop over the top, then:
npm install
npm run db:doctor      # <-- this will tell you exactly what is wrong
```

If the doctor reports missing tables:

```bash
npm run db:setup       # now runs through Node and actually reads .env
npm run db:doctor      # confirm
./test.sh
```

---

## My diagnosis, stated plainly

I have not seen your log, so this is a hypothesis — but it is the only
single cause that produces **all three** of your symptoms at once:

- `/health` **200** — it touches no tables
- `POST /api/auth/owner/register` **500** — writes to `tenants`
- `GET /api/shop/:slug` **500** — reads `tenants`
- everything authenticated **401** — no token, because register failed

**The `db:setup` script never applied the schema to the database the API
uses.**

```json
"db:setup": "psql $DATABASE_URL -f db/schema.sql"
```

`npm run` executes that in a **shell**. `dotenv` only runs inside the
Node process, in `src/server.js`. The shell has never heard of your
`.env`, so `$DATABASE_URL` expanded to an **empty string**, and psql
fell back to its defaults — connecting to a database named after your OS
user and building every table *there*.

The API then boots, dotenv loads `DATABASE_URL` correctly, connects to
`barbershop`… which is empty. Every query returns
`42P01 relation "tenants" does not exist`, which the old error handler
flattened into a generic 500 with no code.

`npm run db:doctor` proves or disproves this in two seconds. If it prints
`connected to "maddoxbeckwith"` instead of `"barbershop"`, or lists
missing tables, that is it.

---

## What's in this drop

### 1. `db/setup.js` — NEW, replaces the psql call

Loads `.env` the same way the server does, connects with the `pg` driver
you already depend on, prints **which database it is writing to**, and
runs the schema in a single transaction. The old psql call had no
`ON_ERROR_STOP`, so a failing statement was skipped in silence.

Also removes the psql dependency entirely.

### 2. `db/doctor.js` — NEW, `npm run db:doctor`

Checks, and prints a fix for each miss:

- `DATABASE_URL` and `JWT_SECRET` present
- can connect at all (distinguishes "no such database", "Postgres not
  running", "bad password")
- **which database it actually landed in vs which one the URL names**
- `pgcrypto` and `btree_gist` extensions
- all 13 tables and every column the code names
- the `no_overlapping_bookings` constraint by name
- performs a real INSERT and rolls it back, so a read-only role or a
  broken default shows up here rather than as a mystery 500

### 3. `db/schema.sql` — fixed a real latent bug

`CREATE EXTENSION btree_gist` was at the **bottom of the file**, after
the `ALTER TABLE bookings ADD CONSTRAINT ... EXCLUDE USING gist` that
depends on it. On a fresh database that ALTER **fails**, and because
psql continued past errors, it failed silently.

Meaning: **the exclusion constraint that prevents double-booking has
probably never existed in your database.** Your own README calls it "the
single most important line in the schema". The doctor checks for it by
name.

Extensions now come first, and the whole file is idempotent
(`IF NOT EXISTS` throughout, triggers dropped before create, the
constraint wrapped in a `DO` block) so re-running it is safe.

### 4. `src/routes/auth.js` — instrumented, as you asked

Every catch block now logs the Postgres code, message, detail, table and
a plain-English hint before handing off:

```
[auth] register FAILED  code=42P01  relation "tenants" does not exist
                                    -> a table is missing — run: npm run db:setup
```

In development the 500 response body now carries the real message
instead of "Something went wrong on our end".

**Also fixed a real bug:** registration ran four statements with no
transaction. If the tenant INSERT succeeded and the owner INSERT then
failed (duplicate email), you were left with an orphaned tenant holding
that slug forever — and could never register that shop name again. It is
one transaction now. The seven `shop_hours` inserts became one statement.

### 5. `src/server.js` — three additions

- **Boot-time database check.** Prints a loud box if it connects to a
  database with no `tenants` table. No more "starts fine, 500s on
  everything".
- **`GET /health/db`** — the check `/health` should have been. Actually
  queries; returns 503 with the reason when the schema is missing.
- **Error handler** now logs `code=`, `detail:`, the route, and a hint
  per Postgres code, and returns the real message in development.

### 6. `frontend/tsconfig.node.json` — your TypeScript error

`"composite": true` and `"noEmit": true` together are illegal:

```
TS6304: Composite projects may not disable emit.
```

My mistake — the standard Vite template omits `noEmit` here. Replaced
with `emitDeclarationOnly` + an `outDir` under `node_modules/.tmp`, so
tsc has something legal to emit and nothing lands in your tree.

### 7. `test.sh` — fails fast instead of cascading

- Runs `db:doctor` **before** anything else and **exits immediately** if
  the database is not ready. No more 39 failures from one cause.
- Checks `/health/db`, not just `/health`.
- If registration fails, it greps the API log for `[auth]` / `[error]`
  and prints those lines, then exits.

---

## If the doctor says the database IS healthy

Then my hypothesis is wrong and I need the actual error. Run:

```bash
npm run dev
# in another terminal:
curl -i -X POST http://localhost:4000/api/auth/owner/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"a@b.com","password":"test12345","shopName":"T","slug":"t-shop"}'
```

Send me:

1. the full response body (it now contains the real message in dev)
2. every `[auth]` and `[error]` line from the API terminal
3. the output of `npm run db:doctor`

That gives me the Postgres code, and the code names the bug.

---

## Still unverified

Everything from round one that depends on runtime, plus:

- `db/setup.js` running the whole schema in one transaction — `CREATE
  EXTENSION` inside a transaction is legal in Postgres, but if your role
  cannot create extensions it will now fail loudly rather than half-apply.
  That is the intended behaviour; the message tells you what to ask your
  admin for.
- `db/doctor.js` column list is derived from what the code queries. If it
  reports a missing column the code never uses, tell me and I'll trim it.
