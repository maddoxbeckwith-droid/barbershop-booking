# v3 — Review management + design pass

## Install

```bash
cd ~/Desktop/barbershop
# copy this drop over the top, then:
npm run db:setup      # adds the custom_reviews table (idempotent, safe to re-run)
npm run db:doctor     # should say healthy, 14 tables
./test.sh
```

`db:setup` is now safe to re-run against your live database — every
statement is `IF NOT EXISTS` and the whole file runs in one transaction.
Nothing you already have is touched.

**Two things I could not do:** push to GitHub (no network access to it
from here — download and push yourself), and check the design in a
browser. Everything visual below is reasoned, not seen.

**One thing that wasn't there:** you asked me to use the `frontend-design`
skill. It isn't installed on your setup — the only skills available to me
are docx, pdf, pptx, xlsx, schedule, morning, skill-creator and
setup-cowork. The design decisions below are mine, and I've written the
reasoning inline in the code so you can argue with any of them.

---

## Phase 1 — Review management

### Storage: a new table, not `review_cache`

You offered either. `review_cache` would have been a bug: it's a Google
Places cache — one JSONB blob per tenant, primary-keyed on `tenant_id`,
**overwritten wholesale every 24 hours** by `getReviews()`. Owner-written
reviews put in there would silently vanish the first time Google
refreshed. Separate table, separate lifecycle.

`custom_reviews`: `id, tenant_id, author, rating (1-5 CHECK), text,
photo_url, reviewed_on, display_order, is_published, created_at,
updated_at`.

Two fields beyond your spec, both earning their place:

- **`is_published`** — lets an owner hide a review without deleting it.
  The alternative is deleting and retyping, and someone will lose a good
  review that way.
- **`reviewed_on`** — the date the customer left it, not the date it was
  typed in. Your card spec asks for a date; `created_at` would show
  "August 2026" on a review from last year.

### Endpoints (`src/routes/owner.js`)

| Method | Route | Notes |
|---|---|---|
| `GET` | `/api/owner/reviews` | includes hidden ones |
| `POST` | `/api/owner/reviews` | validates rating 1–5, text 10–400 chars |
| `PUT` | `/api/owner/reviews/:id` | partial — only sends what changed, so editing the rating can't blank the text |
| `DELETE` | `/api/owner/reviews/:id` | |
| `PUT` | `/api/owner/reviews-order` | `{ids: [...]}` for reordering |

Public payload (`GET /api/shop/:slug`) gained `customReviews`, filtered to
`is_published`. It's wrapped in its own catch: a shop whose database
predates the table renders its whole page and just gets no carousel,
rather than a 500.

### Carousel (`frontend/src/components/ReviewsCarousel.tsx` — new)

Source priority is exactly your spec: owner reviews → Google → render
nothing at all.

Built on **CSS scroll-snap, not a carousel library.** Swipe on touch,
trackpad scroll, keyboard arrows and screen-reader reading order all
work for free, in ~40 lines instead of a 30KB dependency that fights
React's render cycle.

Behaviour worth knowing:

- Auto-rotates every 5s, and **stops on hover, focus, or touch**. A
  carousel that yanks the card away mid-sentence is worse than none.
- Honours `prefers-reduced-motion` — no rotation at all.
- 1 card mobile / 2 tablet / 3 desktop, and the dots page rather than
  index individual cards, so they stay honest at every width.
- Dots are 8px but their tap target is 24px.
- No photo → the author's initial in a brass circle, so a review without
  one still looks deliberate rather than broken.

### Owner UI (`frontend/src/owner/ReviewsManager.tsx` — new)

Rendered as a section inside Shop details, per your file spec.

- Rating is **five real buttons**, not a dropdown. It's the one field on
  the form that should take zero thought.
- Live character counter: grey under 200, amber 200–400, red over 400.
  Your brief says 100–200; the server hard-limits at 400 because beyond
  that the card either clips or grows taller than the two beside it.
- Delete is optimistic with a confirm step, and restores the row if the
  request fails.
- Edit scrolls the form into view — on a long list, clicking Edit and
  seeing nothing move reads as broken.

---

## Phase 2 — Design

### The system (`tailwind.config.js`, `src/index.css`)

The leverage here is that `.card`, `.btn-*`, `.field` and `.tile` are
used by every screen. Upgrading those four classes polished the owner
dashboard, staff diary and booking flow without touching most of their
markup.

**Colour roles**, because this is what stops it looking templated:

| | |
|---|---|
| `ink` #1B3730 | solid surfaces — hero, footer, sidebar — and all body text. Now has 600/700/800/900 shades so the hero gradient has somewhere to go |
| `brass` #C79B3B | money, ratings, and **the one action you want clicked**. Used sparingly on purpose: a page with brass everywhere has no call to action at all |
| `chalk` #EFEFE9 | page background. Not `#FFF` — pure white next to a deep green reads cold and cheap |
| `signal` #B0433A | errors and destructive actions only, never decorative |

**Shadows are tinted with the ink green, not black.** A black shadow
over a warm off-white looks like dirt; a tinted one reads as depth.
Single cheapest thing separating "designed" from "bootstrap default".

**One radius: 8px.** One radius is a decision; three is a mess.

**Type scale is fluid** — `clamp()` on h1/h2/h3, so 375px is readable and
1024px doesn't look like a poster, with no media queries. Body 1.6
line-height, headings 1.1–1.2 (Bodoni falls apart at generous leading).

**44px minimum on every button**, 16px on every input (below that iOS
zooms the page on focus, which on a booking form is genuinely painful).

### Public page (`ShopSite.tsx` — rewritten)

- **Hero:** ink gradient by default, with a brass glow top-right so it
  doesn't read as a flat coloured rectangle. If the owner uploaded a
  photo it sits *under* the same gradient as a scrim — so the headline
  stays legible over whatever they pick. Shop name in brass, one brass
  CTA, address and phone present but deliberately quiet at 13px.
  Added an **open/closed dot** — the first thing a visitor wants at 11pm.
- **Barbers:** 3/2/1 columns. Circular photos at a fixed 112px with
  `object-cover`, so the portrait, landscape and square photos owners
  actually upload all sit together looking intentional. Brass ring
  thickens on hover. Whole card is a link straight to booking *that*
  barber.
- **Services:** striped table above 640px, stacked cards below. Both are
  rendered and toggled with `hidden sm:block`. That duplicates markup,
  but the alternative is a table that either scrolls sideways or squashes
  the price onto two lines — the most common way a small-business site
  looks broken on a phone.
- **Hours:** striped table, today's row badged, closed days grey, open
  hours in brass.
- **FAQ:** accordions with a `+` that rotates to `×`.
- **Footer:** 4 columns (Where / Contact / Hours / Follow), stacking to
  1, with a full-width CTA band above it and a copyright line.
- Sections alternate white and chalk so a long scroll has rhythm.

### Owner dashboard (`OwnerLayout.tsx`)

Mobile nav was a horizontally-scrolling strip. It technically worked and
hid three of six links off-screen with no affordance — an owner on a
phone could not find "Shop details". Now a **hamburger drawer** showing
all six at once, closing on navigation and on scrim tap, with the page
behind it scroll-locked. Desktop sidebar unchanged at 224px, fixed.

### Booking flow (`BookingFlow.tsx`)

- **Progress bar**: five numbered circles on desktop (done = ✓ on ink,
  current = brass, upcoming = grey), and on mobile a "Step 2 of 5" line
  plus a filled bar — five labelled circles don't fit at 375px without
  dropping text below 16px.
- The barber-pole moved *into* the progress bar. A decorative rail down
  the left edge was invisible in practice and stole 12px of width.
- Content capped at ~512px. A booking step is one decision; a wide
  column makes it look like a form.
- **Back button on every step past the first**, Cancel as a quiet link.
- Selection tiles are brass when active, matching the CTA they lead to.

### Everything else

- `ui.tsx`: brass spinner, dismissible green success toast (auto-hides
  3.5s), errors with an icon and a Try again action, modals with
  backdrop blur and a sticky header.
- Staff diary + owner calendar: each barber's column is now a tinted
  panel with brass-edged booking cards — six unbounded stacks of white
  cards all looked like one list.
- Both login screens: gradient background, rounded card, lifted shadow.

---

## Files

**New:** `frontend/src/components/ReviewsCarousel.tsx`,
`frontend/src/owner/ReviewsManager.tsx`

**Rewritten:** `frontend/src/site/ShopSite.tsx`,
`frontend/src/owner/OwnerLayout.tsx`, `frontend/src/components/ui.tsx`,
`frontend/src/index.css`, `frontend/tailwind.config.js`

**Edited:** `db/schema.sql`, `db/doctor.js`, `src/routes/owner.js`,
`src/routes/public.js`, `frontend/src/lib/api.ts`,
`frontend/src/site/BookingFlow.tsx`, `frontend/src/site/BookingView.tsx`,
`frontend/src/owner/ShopSettings.tsx`, `Dashboard.tsx`,
`BookingsCalendar.tsx`, `StaffManager.tsx`, `OwnerLogin.tsx`,
`frontend/src/staff/StaffDiary.tsx`, `StaffLogin.tsx`, `test.sh`

`Reviews.tsx` is left in place but no longer imported — `ReviewsCarousel`
replaces it. Delete it once you've confirmed the carousel works.

---

## What I verified, and what I didn't

**Verified here:** all backend JS parses (`npm run check`), `test.sh`
parses, every JSON config parses, zero unresolved local imports, zero
named imports that the target module doesn't export.

**Not verified:** `npm` is blocked in my sandbox, so I could not run
`tsc --noEmit` or see a single pixel. `test.sh` step 10 runs the
typecheck on your machine — that's the first thing to look at.

**Ranked by how likely it is to bite:**

1. **Tailwind colour shades.** `ink`/`brass`/`chalk`/`steel`/`signal`
   became objects with a `DEFAULT`. `bg-ink`, `text-brass` etc. still
   resolve, but if anything renders transparent or black, a colour class
   somewhere is the cause.
2. **The carousel's `perPage` measurement.** It reads card width from
   the DOM on mount and resize. If the dots show the wrong count, that
   measurement ran before layout settled.
3. **`test.sh` step 9b's public-count check** parses `customReviews` out
   of the JSON with `sed`. It's brittle to key ordering — it prints a
   dim note rather than failing if it can't parse.
4. **Mobile at 375px.** Reasoned about carefully, never looked at.
   Chrome DevTools responsive mode, every page, is the job.

Report failures as file + step + console/API line and I'll fix them.
