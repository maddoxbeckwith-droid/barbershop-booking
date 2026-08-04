# Frontend 502 on Railway

## What I checked

```
GET https://barbershop-booking-production-a83f.up.railway.app/health
  -> 200  {"ok":true,"ts":"2026-08-04T12:35:43.857Z"}     backend is healthy

GET https://radiant-alignment-production-e9f7.up.railway.app/
  -> empty response, no headers, no body
```

The backend answers through the same edge, so Railway's proxy and DNS
are fine. The frontend returns nothing at all — not a 404, not an error
page. That is the edge failing to establish a connection to your
container, which rules out most of what you'd normally suspect:

| Ruled out | Why |
|---|---|
| Build failure | you have `✓ built in 2.15s` |
| Missing `/app/dist` | that produces a Caddy 404, not a 502 |
| SPA routing | that produces a 404 on sub-routes, `/` would still work |
| Caddy crashed | `caddy run` is in your logs and stays up |
| CORS | never causes a 502; it fails in the browser after a 200 |

## The cause

**Caddy is listening on a hardcoded `:3000`. Railway doesn't route to
3000 — it injects a `PORT` variable and dials that port.**

If Railway assigned anything other than 3000, its proxy connects to a
port nothing is bound to. Connection refused → 502. Your container is
healthy, Caddy is running, and **no request ever reaches it**, which is
exactly why there's nothing in the app logs.

That's the whole thing: build log green, process log green, zero request
logs, 502 at the edge.

## The fix

`frontend/Caddyfile` now opens with:

```caddyfile
:{$PORT:3000} {
```

`{$PORT}` reads Railway's variable; `:3000` is the local fallback. Never
hardcode a port on a platform that assigns one.

---

## Deploy it

1. Copy `frontend/Caddyfile` and `frontend/nixpacks.toml` from this drop.
2. Railway → frontend service → **Settings**:
   - Root Directory: `frontend`
   - Build Command: *(leave blank — nixpacks.toml handles it)*
   - Start Command: *(leave blank — same)*
3. Railway → frontend service → **Variables**:

   | Variable | Value |
   |---|---|
   | `VITE_API_URL` | `https://barbershop-booking-production-a83f.up.railway.app` |

   Do **not** set `PORT` yourself. Railway manages it.
4. Redeploy.

```bash
FE=https://radiant-alignment-production-e9f7.up.railway.app

curl -i $FE/healthz          # 200 "ok"  -> Caddy is reachable
curl -i $FE/                 # 200 text/html
curl -i $FE/owner/login      # 200 text/html (SPA fallback working)
```

Then open the URL — you should get the login screen on the ink gradient.

---

## The next bug, before you hit it

**`VITE_API_URL` is baked in at build time, not read at runtime.**

Vite substitutes `import.meta.env.VITE_API_URL` into the JS bundle during
`npm run build`. Setting it in Railway *after* a deploy does nothing —
the old value is already inside the shipped file.

Your `lib/api.ts` falls back to `http://localhost:4000`. So if that
variable isn't present *before* the build runs, the site will load
perfectly and every single API call will go to the visitor's own
machine. Symptom: login page renders, login button does nothing, console
shows `ERR_CONNECTION_REFUSED` to localhost.

It must be a service variable **before** the build, and changing it
needs a **redeploy**, not a restart.

**And on the backend service**, set `CORS_ORIGIN` to the frontend's URL:

```
CORS_ORIGIN=https://radiant-alignment-production-e9f7.up.railway.app
```

Otherwise the browser blocks every request after a successful 200.

---

## Plan B: drop Caddy entirely

`frontend/serve.js` — zero dependencies, ~40 lines of Node's own `http`
and `fs`. If Caddy keeps misbehaving, this removes a whole moving part:
no Caddyfile, no Caddy binary, no TLS machinery to misfire. Node is
already in the image because the build needs it.

To switch: set the Railway **Start Command** to `node serve.js` and
delete `nixpacks.toml` (or drop `caddy` from `nixPkgs`).

It binds `0.0.0.0:$PORT`, serves `dist/`, falls back to `index.html`,
caches hashed assets forever and never caches `index.html`, and exits
loudly at boot if `dist/` or `index.html` is missing rather than serving
404s at you.

I ran it here against a fake `dist/`:

```
GET /                        200  text/html
GET /owner/login             200  text/html          SPA fallback
GET /assets/main-abc123.css  200  immutable, 1 year
GET /healthz                 200  ok
POST /                       405
GET /%2e%2e%2f..%2fetc/passwd 403 Forbidden          traversal blocked
```

---

## If it's still 502 after this

Work down the list — each step rules out the one above it.

1. **`curl -i $FE/healthz`** → 200 means Caddy is reachable and the
   problem is `/app/dist`. Still 502 means the port is still wrong.
2. **Railway → Settings → Networking → target port.** If a port is
   pinned there, it must match what Caddy binds. Clearing it lets
   Railway use `$PORT`, which is what you want.
3. **Deploy log, install phase.** If `npm ci` failed on a missing
   `frontend/package-lock.json`, nothing after it ran. `nixpacks.toml`
   falls back to `npm install`, but commit the lockfile.
4. **Root Directory.** If it isn't `frontend`, `/app` is the repo root,
   `dist` lands at `/app/frontend/dist`, and Caddy's `root * /app/dist`
   points at nothing. Caddy would 404, not 502 — but check it.
5. **Add `caddy validate` before the start command** to confirm the
   Caddyfile parses at all:
   ```
   caddy validate --config /app/Caddyfile --adapter caddyfile
   ```
6. **Switch to `node serve.js`.** It prints the port it bound and the
   files it found. Two lines of log tell you which half is broken.

---

## Not verified

I can't reach your Railway dashboard, deploy, or read the container's
filesystem — so I can't literally confirm `/app/dist` exists, which was
your point 2. `curl $FE/healthz` answers it in one call: Caddy up + no
`/` means the directory is the problem, no `/healthz` means it's still
the port.

The port diagnosis is inference from the symptom set, not something I
watched happen. It fits every data point, and it's the single most
common cause of exactly this failure on Railway — but if `/healthz`
answers after deploying this and `/` still doesn't, I was wrong about
which half it is, and it's the dist path. Send me the deploy log and the
output of those three curls.

I also can't push. Commit and push to `dev` yourself.
