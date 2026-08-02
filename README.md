# Barbershop Booking Platform — Backend

Multi-tenant. One codebase, every barbershop is a row in `tenants`.
Each shop gets `yourdomain.com/shop/their-slug`.

## Setup

```bash
npm install
cp .env.example .env          # fill in DATABASE_URL and JWT_SECRET
createdb barbershop
npm run db:setup
npm run dev
```

Runs on `:4000`. Health check: `GET /health`.

Leave `RESEND_API_KEY` blank — emails print to the console so you can
test the full booking flow with no email account set up.

## API

### Auth
| Method | Route | Purpose |
|---|---|---|
| POST | `/api/auth/owner/register` | New shop signs up |
| POST | `/api/auth/owner/login` | Owner login |
| POST | `/api/auth/staff/login` | Staff login (shared shop password) |

### Public (no auth — `:slug` is the shop's web address)
| Method | Route | Purpose |
|---|---|---|
| GET | `/api/shop/:slug` | Everything the website needs in one call |
| GET | `/api/shop/:slug/staff/:staffId/services` | Menu for one barber |
| GET | `/api/shop/:slug/slots?staffId=&serviceId=&date=` | Bookable times |
| GET | `/api/shop/:slug/days?staffId=&serviceId=&year=&month=` | Which days have space |
| POST | `/api/shop/:slug/bookings` | Create booking |
| GET | `/api/shop/:slug/bookings/:token` | Customer views booking |
| POST | `/api/shop/:slug/bookings/:token/cancel` | Customer cancels |

### Owner (Bearer token, role `owner`)
`/api/owner/shop` · `/staff` · `/staff/:id/availability` · `/services` ·
`/hours` · `/bookings` · `/portfolio` · `/faqs` · `/summary` · `/staff-password`

### Staff (Bearer token, role `staff`)
`/api/staff/barbers` · `/api/staff/diary?staffId=&from=&to=` ·
`PATCH /api/staff/bookings/:id/status`

## Three decisions worth knowing about

**1. Double-booking is prevented by the database, not the code.**
`bookings` has a Postgres exclusion constraint on
`(staff_id, tstzrange(starts_at, ends_at))`. Two customers clicking
confirm on the same slot in the same second — one gets a 409, never
both. Application checks alone will not save you here, and a
double-booked barber is exactly the thing that gets you fired by a
customer in month two.

**2. Prices are integers (pence), never floats.**
`price_pence = 2500` is £25.00. Floats introduce rounding errors in money.

**3. Bookings snapshot the service name and price.**
When the owner raises a haircut from £20 to £25, last month's bookings
still read £20. Without this, changing the menu silently rewrites history.

## Times and timezones

Everything stored as `TIMESTAMPTZ` (UTC). Every calculation converts to
the shop's timezone first (`tenants.timezone`, default `Europe/London`).
This is what stops bookings drifting by an hour when the clocks change
in October — a real bug that will otherwise appear in month six and be
very hard to explain to a customer.

## Slot logic (`src/services/availability.js`)

A time is offered only when all five hold:
1. shop is open for the whole slot
2. barber is rostered on for the whole slot
3. no time off overlapping
4. no existing booking overlapping
5. at least 60 minutes in the future

Slots are generated on 15-minute boundaries with the length of the
chosen service. A 45-minute fade offers 9:00, 9:15, 9:30 — this packs
the diary much tighter than fixed hourly slots and is what barbers
actually expect.

Both constants are at the top of the file:
`SLOT_STEP_MINUTES` and `MIN_LEAD_TIME_MINUTES`.

## What is deliberately not built yet

SMS reminders, deposits/payments, Google Calendar sync, multi-location,
recurring bookings, waitlists. Do not build any of these until a paying
customer asks. SMS is the one most likely to come up first — no-shows
are the number one complaint from barbers — so if it does, that is a
real signal and worth prioritising.

## Next

Frontend: three apps against this API — public website + booking flow,
owner dashboard, staff diary.
