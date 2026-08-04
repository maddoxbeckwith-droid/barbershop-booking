# Landing page + directory + leads

## Install

```bash
npm run db:setup     # adds tenants.is_listed and the leads table
npm run db:doctor    # should show 15 tables, all green
./test.sh
```

On Railway: redeploy the backend, then `POST /api/setup/init-database`
with `{"force": true}` to pick up the two new schema objects.

Add to `.env`:

```
LEADS_EMAIL=Hnm44bs@gmail.com
```

Frontend needs a rebuild — `/` is a new route.

---

## No "UI/UX Pro Max" skill installed

Same as `frontend-design` last round. Your available skills are docx,
pdf, pptx, xlsx, schedule, morning, skill-creator, setup-cowork. Nothing
for design.

So the design is mine, extending the system already in the codebase
(ink/brass/chalk, Bodoni + Archivo, 8px radius, ink-tinted shadows,
200ms transitions). Reasoning is inline in the code so you can argue
with any of it.

---

## The one structural decision worth your attention

**A landing page serves two audiences who want opposite things.** A
customer wants a haircut. A shop owner wants software. Trying to serve
both in one hero produces a page that converts neither.

So the page is sequenced, not mixed:

- **Hero + directory** — customers only. Chalk and white, light.
- **Leads section** — flips to the ink gradient. A hard visual break
  that reads as "this part isn't for you" to a customer and "this part
  is for you" to an owner. The nav's "For barbers" link jumps there.
- **Footer** — both, split into columns by audience.

---

## Backend

### Schema

```sql
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS is_listed BOOLEAN NOT NULL DEFAULT TRUE;
CREATE TABLE IF NOT EXISTS leads (...);
```

Two departures from your spec, both deliberate:

**`TEXT`, not `VARCHAR(n)`.** In Postgres they're the same type
underneath, but `VARCHAR(20)` on phone rejects
`+44 (0)20 7946 0958` with a hard 500 — and the one thing a leads form
must never do is lose a lead. Length is capped in the API, where it can
return a readable message instead of a constraint violation.

**`TIMESTAMPTZ`, not `TIMESTAMP`.** Every other timestamp in this schema
is timezone-aware. A naive column here would be the only one that drifts
when the clocks change.

Also added `status` (`new`/`contacted`/`converted`/`rejected`), `source`
and `ip` — light CRM so you can work the list without exporting to a
spreadsheet, and triage spam if it shows up.

### `GET /api/shops`

Every shop with `is_listed AND is_active`, newest first, with a live
barber count.

The count is a `LEFT JOIN ... COUNT FILTER`, not a per-row subquery — a
shop with no barbers yet still appears (badged "Setting up") rather than
vanishing from the directory it just joined.

Cached 60s. It's the landing page's only blocking call and the data
changes when someone signs up, which is rare.

**Why not in `public.js`, as you asked:** that router opens with
`router.use('/:slug', resolveTenant)` and is mounted at `/api/shop`.
Anything added there becomes `/api/shop/<x>` and gets tenant-resolved
first. `/api/shops` isn't tenant-scoped and `/api/leads` isn't a shop.
New file: `src/routes/directory.js`, mounted at `/api` **after** the
specific mounts so it can never shadow them.

### `POST /api/leads`

Validates, saves, then emails `LEADS_EMAIL` with `reply_to` set to the
lead — hit Reply in your inbox and you're writing to them.

The row commits **before** the email is attempted. A dead mail provider
must never cost you a lead or show the person an error.

**This is an unauthenticated public write endpoint, so bots will find
it.** Three defences:

1. Rate limit — 5 per IP per hour
2. Honeypot — a hidden `website` field. Humans never see it; most
   scrapers fill every input. Returns **200** so the bot gets no signal
   to adapt against, and saves nothing.
3. Length caps with readable errors, not a 500 from the database

### `POST /api/auth/owner/register`

Now writes `is_listed = TRUE` explicitly rather than leaning on the
column default, so the intent survives a future schema change. A new
shop is in the directory the moment it registers — no approval queue to
forget about.

---

## Frontend

`frontend/src/pages/LandingPage.tsx` — nav, hero, directory, leads,
footer. `/` is now the landing page.

**`/` used to redirect to `/owner/login`.** Anyone typing your bare
domain landed on a shop owner's login form. That's fixed by this change,
and it was worth fixing on its own.

Details that matter:

- **Nav** is transparent over the hero and goes solid on scroll. Always
  solid steals 64px from the hero on a phone; always transparent becomes
  unreadable over the directory. Hamburger below 640px with an animated
  X.
- **Hero** is a gradient, not a stock photo — a generic barber image
  dates the page and costs 400KB. Two soft brass/moss glows give it
  depth. The barber-pole hairline runs along the bottom edge.
- **Search** filters client-side across name, city, address and
  postcode. The whole directory is one small payload, so in-memory is
  instant and costs no round trip — right until you have hundreds of
  shops.
- **Shop cards** are uniform height whether or not the owner uploaded a
  header photo (gradient + initial as fallback), so one empty shop
  doesn't punch a hole in the grid. Barber count badge, hover lift,
  arrow that slides on hover. 1/2/3 columns.
- **"Show 9 more"** rather than infinite scroll. Infinite scroll makes
  the footer unreachable, and the footer has your contact details.
- **Leads form** validates on blur, not on keystroke — validating while
  someone is still typing their email is the most irritating pattern on
  the web. Success state replaces the form and takes focus so a screen
  reader announces it and a phone user isn't left staring at an empty
  form.

---

## What I verified

Backend JS parses, `test.sh` parses, zero unresolved imports, zero named
imports the target doesn't export, route mount order confirmed
(`/api/shops` can't shadow `/api/shop/:slug`), `is_listed` wired through
schema → register → directory query, `sendLeadNotification` exported and
imported correctly.

`test.sh` gained nine assertions: directory returns shops, the shop
registered in step 3 appears **automatically**, `barber_count` present,
valid lead → 201, bad email → 400, missing shop name → 400, honeypot →
200-and-discarded.

## What I couldn't

No npm (registry blocked here), so no `tsc --noEmit` — `test.sh` step 10
runs it on your machine. And I haven't seen a pixel of this.

Most likely to bite, in order:

1. **`/api` mount order.** Verified by reading, not by running. If
   `/api/shop/<slug>` ever 404s after this, that's the first suspect.
2. **The `COUNT FILTER` + `GROUP BY t.id`** in the directory query. If
   barber counts look wrong, it's there.
3. **Nav scroll listener** on iOS Safari — the transparent-to-solid
   transition is the fiddliest thing on the page.
4. **375px.** Reasoned about, never looked at.

---

## Push

```bash
git checkout dev
git add .
git commit -m "feat: landing page with shop directory and leads form"
git push origin dev
```

I can't push from here.
