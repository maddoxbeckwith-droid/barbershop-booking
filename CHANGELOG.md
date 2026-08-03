# Production rebuild — change log

**Written, not verified.** None of this has been run against a database
or loaded in a browser. Every section that depends on runtime behaviour
is marked `// NEEDS TESTING:` in the code. Search for that string.

---

## READ THIS FIRST — two things to fix before you push

**1. Your `.env` is committed to a public repo.**
`https://github.com/maddoxbeckwith-droid/barbershop-booking/blob/main/.env`
is publicly readable right now. Whatever `JWT_SECRET`, database URL or
API key is in there should be treated as burned.

```bash
cd ~/Desktop/barbershop
git rm --cached .env
# then rotate: new JWT_SECRET, new DB password, new Google/Resend keys
```

Rotating `JWT_SECRET` logs everyone out. That is fine — you have no
customers yet, and it is the cheapest it will ever be to do.

**2. `node_modules/` is committed.** It bloats the repo and makes every
diff unreadable.

```bash
git rm -r --cached node_modules
```

A `.gitignore` covering both is included in this drop.

---

## The five reported bugs — what was actually wrong

| # | Reported | Real cause |
|---|----------|-----------|
| 1 | `GET /shop/:slug` returns 404 | **Frontend, not backend.** `ShopSite.tsx` called `api('/shop/…')` with no `/api` prefix. Express fell through to its catch-all 404. The backend route was always correct. |
| 2 | Public page loads blank | `shop.about` read instead of `shop.about_text`; `ReviewData` imported from a module that didn't export it (breaks `npm run build`); hours printed raw as `09:00:00`; FAQ keys were all `undefined` because the API never selected `faqs.id`. |
| 3 | "Book Now" doesn't work | `ShopSite` swapped local state and rendered `<BookingFlow slug onBooked>` — props that component doesn't accept. It reads the URL. After booking, `navigate()` matched the `/shop/:slug/*` wildcard back to `ShopSite`, which reset to the homepage. Booking is now a real route. |
| 4 | Staff diary blank | The diary fetch had `.then` and no `.catch`. Any failure (expired 12h token being the usual one) left state at `null` forever, which renders as an eternal spinner. |
| 5 | Owner calendar broken | `const { shop } = useOutletContext()` — but `OwnerLayout` rendered a nested `<Routes>`, not an `<Outlet>`, so the context was `null` and destructuring it threw during render. React unmounted the whole tree: white screen, every time. |

### Bugs found that weren't reported

- **Timezone bug in booking creation** (`src/routes/public.js`). The
  availability re-check derived the date with
  `new Date(startsAt).toISOString().slice(0,10)` — the **UTC** date. In
  British Summer Time, an early-morning booking resolves to the previous
  UTC day, so it checked the wrong day's slots and rejected a valid
  booking with a 409. Now computed in the shop's timezone.
- **helmet blocked every uploaded image.** Default
  `Cross-Origin-Resource-Policy: same-origin` stops a page on `:5173`
  loading an image from `:4000`. Uploads would have "worked" and every
  photo would have rendered as a broken-image icon.
- **`StaffLogin` navigated to `/staff/diary`**, a route that has never
  existed. It only worked by accident under the old wildcard.
- **`useOwnerAuth()` never exposed `logout`**, which `OwnerLayout`
  destructured — the log-out button threw on click.
- **Fonts were never loaded.** `tailwind.config.js` named Bodoni Moda,
  Archivo and JetBrains Mono; `index.html` linked none of them, and
  `font-sans` wasn't mapped to Archivo. The whole site rendered in
  system fonts.
- **`getAvailableDays` made ~217 database queries per calendar render**
  (one `getAvailableSlots` call per day, six queries each).
- **`PUT /owner/staff/:id/availability` deleted the rota before
  validating it**, so one malformed row wiped a barber's whole week.
- **No pool error handler** in `src/db.js` — an idle-client error (e.g.
  Postgres restart) is an unhandled error event that kills the process.

---

## File-by-file

### Backend

| File | Change |
|------|--------|
| `src/server.js` | Creates `public/uploads/{logos,staff,portfolio,hero}` at boot. Sets `Cross-Origin-Resource-Policy: cross-origin` so uploaded images actually load in the browser. Serves `/uploads` statically. `CORS_ORIGIN` now accepts a comma-separated list. Multer error codes translated to human messages. Fails fast with a clear message if `DATABASE_URL` or `JWT_SECRET` is missing. Clean SIGINT/SIGTERM shutdown. Public rate limit raised 60 → 120/min. |
| `src/db.js` | Added `pool.on('error')` handler, connection/idle timeouts, and a ROLLBACK that can't mask the original error. |
| `src/middleware/auth.js` | `resolveTenant` wrapped in try/catch (it was an async function with no error path — a DB blip became a hung request). Slug normalised and format-checked. Caches `req.tenantTimezone`. Token `tenantId` presence checked. |
| `src/middleware/upload.js` | **NEW.** Multer disk storage, 5MB limit, MIME allowlist (jpg/png/webp/gif/avif), client filename never trusted, random unguessable filenames scoped by tenant. |
| `src/routes/public.js` | Fixed the UTC-vs-shop-timezone date bug in booking creation. Selects `faqs.id`. Full input validation with specific messages. Past-date rejection. Postgres `22P02` (bad UUID) turned into 400/404 instead of 500. Booking view returns the shop timezone. |
| `src/routes/owner.js` | **Added:** `POST /upload/logo`, `/upload/hero`, `/upload/staff/:id`, `/upload/portfolio` (multi). **Added:** `GET /hours`, `GET /faqs`, `GET /portfolio` so owner screens stop reading the public API. Rota validated before the delete. Tenant ownership checked on staff photo upload. Empty strings saved as NULL. Service duration/price validated. Blank FAQs dropped. `23P01` on re-confirm returns a friendly 409. |
| `src/routes/staff-portal.js` | **Added** `GET /shop` returning the shop timezone (the diary was rendering in the browser's timezone). Bad-UUID handling on diary and status update. |
| `src/services/availability.js` | Rewrote `getAvailableDays` to load a whole month in one query set instead of ~217. Extracted a pure `computeSlots()` so both entry points cannot drift. Explicit past-date short-circuit. Slot times returned as UTC. Invalid-UUID guard. Loop ceiling so a corrupt window can't hang the server. |
| `package.json` | Added `multer`. Added `npm run check` (parses every backend file). |
| `.gitignore` | **NEW.** `.env`, `node_modules`, uploads. |
| `.env.example` | Documented `PUBLIC_URL` (must point at the **frontend**, it builds the cancel link) and comma-separated `CORS_ORIGIN`. |
| `public/uploads/*/.gitkeep` | **NEW.** Directory structure. |

`src/routes/auth.js`, `src/services/email.js`, `src/services/reviews.js`
and `db/schema.sql` are **unchanged** — they were correct.

### Frontend

| File | Change |
|------|--------|
| `src/App.tsx` | Real nested routes: `/shop/:slug`, `/shop/:slug/book`, `/shop/:slug/booking/:token`, `/owner/*` under an `<Outlet>` layout, `/staff`. Wrapped in an ErrorBoundary. 404 page. |
| `src/components/ErrorBoundary.tsx` | **NEW.** Turns the next white screen into a readable message. |
| `src/lib/api.ts` | Path normaliser kills the missing-`/api` bug class permanently. `assetUrl()` for upload paths. `upload()` for multipart (never sets Content-Type by hand — that strips the boundary). 15s timeout, retries on network failure and 5xx for GETs only (never replays a POST). Readable errors for non-JSON responses. `ReviewData` and shared payload types moved here. |
| `src/lib/auth.tsx` | `logout` alias added. All `localStorage` access wrapped (Safari private mode threw and took the app down before first paint). |
| `src/lib/format.ts` | `fmt(iso, pattern, tz)` — the single place a time becomes text, always in the **shop's** timezone. `hoursLabel`, `looksLikeEmail`, `WEEK_ORDER`. |
| `src/components/ui.tsx` | Modal: Escape to close, background scroll lock, sticky header. `Field` takes an `error`. Added `Toast`. ARIA roles. |
| `src/components/ImageUpload.tsx` | **NEW.** Single + multi file pickers with instant local preview, client-side size/type checks, `accept="image/*"` so iOS offers the camera. |
| `src/components/Reviews.tsx` | Type moved to `lib/api`. `Stars` clamped (a null rating produced NaN and rendered zero stars). Broken avatar images hide themselves. |
| `src/site/ShopSite.tsx` | Rewritten. Fixed the 404, `about_text`, FAQ keys, raw `09:00:00` times. Hero image + scrim, real barber bios (was a hardcoded "Professional barber" for everyone), gallery section, per-barber "Book with X" deep links, footer with today's hours. |
| `src/site/BookingFlow.tsx` | Race conditions killed (clicking through days made the slower response win). Real email validation. Shop-timezone day list and times. Empty states for "no barbers" and "no services". Refetches slots properly after a 409. |
| `src/site/BookingView.tsx` | Shop-timezone formatting. A failed cancel no longer replaces the whole page with an error. Full address, back link. |
| `src/staff/StaffDiary.tsx` | Added the missing `.catch` (the eternal-spinner bug). Only a real 401/403 logs you out. Stale `bb_staff_id` self-heals. Shop-timezone times. Day's takings total. |
| `src/staff/StaffLogin.tsx` | Fixed navigate to a non-existent `/staff/diary` route. localStorage wrapped. |
| `src/owner/OwnerLayout.tsx` | Rewritten as `<Outlet context={{shop, reloadShop}}>` — this is the fix for the calendar white screen. Auth guard. Real shop name (was hardcoded "Fetcham Barbers"). `<NavLink>` instead of `<a href>` (every click was a full page reload). Responsive: top nav on mobile, sidebar from `sm`. |
| `src/owner/Dashboard.tsx` | Was a hardcoded placeholder that never called the API. Now shows today's count, week count, week's takings, 30-day no-shows, today's diary, and first-run setup steps. |
| `src/owner/BookingsCalendar.tsx` | Fixed the null-context crash. Monday-first week. Columns render even on an empty day. Effect no longer re-runs every render. Shop-timezone times. Horizontal scroll on mobile. |
| `src/owner/StaffManager.tsx` | **Photo upload added.** Rota validated before save. Load errors handled. Photos actually display (relative paths were passed straight to `<img>`). |
| `src/owner/ShopSettings.tsx` | **Logo, header photo and multi-file gallery upload added** (pasting a URL still works). Reads owner endpoints instead of the public API. Every save has error handling — several were silent. Renaming the shop refreshes the sidebar. |
| `src/owner/ServicesManager.tsx` | Load/delete error handling. `£25` and `25,` no longer parse to NaN. Delete confirmation. `import type`. |
| `src/owner/HoursManager.tsx` | Reads the new `GET /api/owner/hours` instead of the public endpoint. Validates close > open. Error handling. |
| `src/owner/OwnerLogin.tsx` | Client-side validation, slug sanitised as you type, Enter submits everywhere. |
| `src/index.css` | 44px minimum tap targets. 16px inputs (stops iOS zooming on focus). Heading leading. Everything else preserved, including the barber-pole. |
| `tailwind.config.js` | **`font-sans` mapped to Archivo** — `index.css` applied it to `<body>` and it resolved to the system stack, so Archivo never rendered anywhere. Added `serif`. `xs: 375px` breakpoint. |
| `index.html` | **Google Fonts link added** (all three faces were configured and never loaded). preconnect, `display=swap`, theme-color, meta description. |
| `vite.config.ts` | `strictPort` (a silent move to 5174 breaks CORS and looks like a dead backend). `host: true` so you can test on a real phone. Sourcemaps. |
| `tsconfig.json` / `tsconfig.node.json` / `postcss.config.js` / `src/vite-env.d.ts` | Standard configs, `noUnusedLocals: false` so a stray import can't block a deploy. |
| `frontend/.env.example` | **NEW.** `VITE_API_URL`. |

---

## Installing this drop

```bash
cd ~/Desktop/barbershop

# copy the files from this drop over the top, preserving structure

npm install                 # picks up multer
cd frontend && npm install && cd ..

cp frontend/.env.example frontend/.env   # if you don't have one

chmod +x test.sh && ./test.sh
```

Then push:

```bash
git rm --cached .env
git rm -r --cached node_modules
git add .
git commit -m "refactor: production rebuild - all phases complete"
git push origin main
```

---

## What I could not check, ranked by how likely it is to bite

1. **Every upload endpoint.** Multer's field names must match the
   frontend exactly (`file` for single, `files` for portfolio). If an
   upload returns "No image received", that pairing is where to look.
2. **The `Cross-Origin-Resource-Policy` header.** If images upload fine
   but render as broken icons, this is it. `test.sh` step 9 checks it.
3. **The rewritten `getAvailableDays`.** Same maths, restructured. The
   old version was slow but correct; compare a month's output against
   the day-by-day endpoint before you trust it.
4. **`dayjs.tz(dateString, tz)`** in the three calendar screens. If day
   boundaries look off by a few hours, that call is the suspect.
5. **Luxon `weekday % 7`** mapping to the schema's Sunday=0. Unchanged
   from your code, but it now drives more paths.
6. **Google reviews.** Needs a real Place ID and a real key; I have
   confirmed neither.
7. **Mobile layouts at 375px.** I have reasoned about them; I have not
   looked at them.

Report failures with the file, the step from `test.sh`, and the console
or API log line, and I'll fix them.
