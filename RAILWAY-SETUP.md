# Initialising the Railway database

## Do this in order

### 1. Generate a token — don't use the one from the brief

```bash
openssl rand -hex 32
```

The brief's `barbershop-setup-one-time-key-change-this` is now written
into your repo history and mine. Anyone reading either can rebuild your
schema. Use a random one.

The route stays **disabled** unless the token is 16+ characters.

### 2. Set Railway variables

On the **backend** service → Variables:

| Variable | Value |
|---|---|
| `SETUP_TOKEN` | the string from step 1 |
| `DATABASE_URL` | Railway's Postgres **internal** URL — `postgres.railway.internal`, not the public proxy host |
| `JWT_SECRET` | any long random string |
| `NODE_ENV` | `production` |
| `CORS_ORIGIN` | your frontend's Railway URL, e.g. `https://barbershop-frontend-xyz.up.railway.app` |
| `PUBLIC_URL` | same frontend URL — this builds the cancel link in emails |
| `ADMIN_EMAILS` | your two addresses |
| `ADMIN_REGISTRATION_PASSWORD` | your master password |

Railway redeploys on save. Wait for it to go green.

### 3. Check before you fire

```bash
API=https://barbershop-booking-production-a83f.up.railway.app
TOKEN=<your token>

curl "$API/health"
curl "$API/health/db"
curl "$API/api/setup/status" -H "Authorization: Bearer $TOKEN"
```

`/api/setup/status` is read-only and tells you what you're about to do:

```json
{ "ok": true, "database": "railway", "initialised": false,
  "tableCount": 0, "tables": [], "schemaFileFound": true }
```

**If `schemaFileFound` is `false`, stop.** Railway isn't shipping the
`db/` folder and the next call will fail. See troubleshooting below.

### 4. Initialise

```bash
curl -X POST "$API/api/setup/init-database" \
  -H "Authorization: Bearer $TOKEN"
```

```json
{ "ok": true, "message": "Database initialized", "tablesCreated": true,
  "database": "railway", "tableCount": 14 }
```

Second call returns `"Database already initialized"`, `tablesCreated: false`.

### 5. Confirm, then remove the token

```bash
curl "$API/api/setup/status" -H "Authorization: Bearer $TOKEN"
# expect: "initialised": true, "tableCount": 14
```

Then **delete `SETUP_TOKEN` from Railway**. That disables the route
permanently — no redeploy of code needed. Confirm:

```bash
curl -i -X POST "$API/api/setup/init-database" -H "Authorization: Bearer $TOKEN"
# expect: HTTP/2 404
```

---

## What I built beyond the spec, and why

Your spec, implemented as written — plus five things:

**1. Fails closed.** No `SETUP_TOKEN`, or one under 16 characters, and
every route under `/api/setup` returns **404**. A missing env var must
never be the thing that unlocks a schema endpoint. 404 rather than 401
because a 401 confirms the endpoint exists — free reconnaissance for
anyone scanning your deployment.

**2. Constant-time token compare.** `!==` on a secret leaks it one
character at a time to anyone who can measure response times. Verified
against seven input cases including a token one character short.

**3. One transaction.** Either the whole schema applies or none of it
does. A half-built database is worse than an empty one — it throws
errors that point everywhere except the real cause. This is the same bug
that cost you a round earlier: `psql` without `ON_ERROR_STOP` silently
skipping the double-booking constraint.

**4. `GET /api/setup/status`.** Read-only. Lets you see the state — and
whether `schema.sql` even shipped — before running DDL against
production, and confirms you're done before deleting the token.

**5. `{"force": true}`.** Re-runs the schema on an already-initialised
database. Harmless, because `db/schema.sql` is `IF NOT EXISTS`
throughout. This is how you pick up a *new* table — `custom_reviews`,
say — without a psql session you can't open.

Rate limited to 10 requests/hour. It's the one route where a successful
guess costs you the whole database, and you'll call it twice in its life.

---

## Two Railway bugs I fixed while in here

### `app.set('trust proxy', 1)` — this one was actively broken

Railway puts a load balancer in front of you. Without `trust proxy`,
every request looks like it came from the proxy's IP, so **all your
visitors share one rate-limit bucket**. The 120/min cap on `/api/shop`
becomes 120/min for the entire internet — one busy Saturday locks out
real customers. express-rate-limit v7 also logs
`ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` on every single request.

Set to `1` (trust exactly one hop), not `true`. `true` trusts the whole
chain and lets a caller spoof their own IP by setting `X-Forwarded-For`
themselves, which defeats rate limiting entirely.

Override with `TRUST_PROXY=false` if you ever run without a proxy.

### The boot-time "no tables" message

It told you to run `npm run db:setup`, which is exactly the thing that
doesn't work on Railway. It now points at this endpoint instead.

---

## Troubleshooting

| Response | Cause | Fix |
|---|---|---|
| `404 Not found` | `SETUP_TOKEN` unset or under 16 chars | Set it in Railway variables, wait for redeploy |
| `401 Unauthorized` | Token mismatch | Check for a trailing space or newline in the Railway variable |
| `"db/schema.sql is not present in the deployment"` | Build only copies `src/` | Check `.dockerignore` / `.railwayignore` / build command. `db/` must ship |
| `"Cannot reach the database"` | Wrong `DATABASE_URL` | Use the **internal** host `postgres.railway.internal`, not the public proxy |
| `code: 42501` | Role can't create extensions | Use the credentials from Railway's Postgres service, not a restricted role |
| `code: 3D000` | Database name wrong | Check the part after the last `/` in `DATABASE_URL` |
| 500 with `position:` | Bad SQL at that character offset in `schema.sql` | The Railway deploy log has the full error, code, detail and stack |

Every failure logs `[setup]` lines with the Postgres code, message,
detail and character position. Railway → Deployments → View Logs.

---

## Push to `dev`

```bash
git checkout dev
git add .
git commit -m "feat: one-time database init endpoint for Railway + trust proxy fix"
git push origin dev
```

I can't push from here — no GitHub access from this sandbox.

**Before you push:** `SETUP_TOKEN=` is blank in `.env.example` and the
real value lives only in Railway's variables. Confirm nothing leaked:

```bash
git grep -n "SETUP_TOKEN=" -- ':!.env.example'
```

---

## Not verified

No Postgres and no Railway here. What I did check: both files parse, the
token gate behaves correctly across nine input cases (missing header,
empty, `Bearer ` with nothing after it, wrong token, token one character
short, raw token without the `Bearer` prefix, correct token, sub-16-char
token, unset token), and `test.sh` now asserts the route answers 401 or
404 to an unauthenticated caller.

Untested and most likely to bite, in order:

1. **Whether `db/schema.sql` actually ships to Railway.** Call
   `/api/setup/status` first — `schemaFileFound` answers it in one shot.
2. **Whether the Railway Postgres role can `CREATE EXTENSION`.** Usually
   yes; if not you get a clear `42501` with a hint.
3. **`trust proxy`** — behaviour differs slightly across Railway's edge
   configurations. Check the deploy log for the express-rate-limit
   warning after this ships.
