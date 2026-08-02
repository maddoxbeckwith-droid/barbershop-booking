# Frontend

One React app, three route trees. Not three apps — shared API client,
one deploy, one place to fix a bug.

```
/shop/:slug            website (customers)
/shop/:slug/book       booking flow
/shop/:slug/booking/:token   confirmation + self-service cancel
/owner/login  → /owner/*     owner dashboard
/staff/login  → /staff/diary barber's day
```

## Run it

The backend must be running first (`npm run dev` in the parent folder,
port 4000).

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Opens on `http://localhost:5173`.

**First run, in this order** — the app is empty until a shop exists:
1. `/owner/login` → "Set up a new shop" → pick a web address (e.g. `test-barbers`)
2. Barbers → add one, tick some working days
3. Price list → add a service
4. Opening hours → check them
5. Shop details → set a barber password
6. Open `/shop/test-barbers` and book yourself in
7. The booking confirmation email prints to the **backend terminal**

## Design direction

Hand-painted barbershop signwriting: deep enamel green, gold leaf,
chrome. Bodoni Moda for display (the fat didone of gold-leaf window
lettering), Archivo for body, JetBrains Mono for times — a diary reads
better when times line up in a column.

The signature element is the **barber pole** on the booking flow: a real
CSS helix that fills as the customer moves through the five steps.
Everything else is deliberately quiet so it stays the one loud thing.

## Things worth knowing

**Money.** The API sends pence. `money()` in `lib/format.ts` is the only
place that divides by 100. Forms take pounds and convert once on submit.

**Time.** The API sends UTC. Everything renders through
`dayjs().tz(shop.timezone)`. Don't format a raw ISO string anywhere.

**Availability.** The frontend never calculates a free slot. It asks
`/slots` and renders the answer. If the times look wrong, the bug is in
the backend, not here.

**The 409.** If someone takes the slot while your customer is typing
their name, the API returns 409 and the flow drops them back to the time
picker with the slot removed. This will happen in a busy shop.

**The owner's diary is a day view, one column per barber.** A month grid
demos well and is useless at 9am on a Saturday, which is when this screen
actually gets opened.

## Not built (on purpose)

SMS reminders, payments, Google Calendar sync, Google reviews,
multi-location. Build them when a paying customer asks, not before.

## Not yet verified

This code has not been installed, type-checked or run — the build
environment had no network access, so `npm install` failed. Expect to
fix some things on first run. Nothing here is architecturally
complicated; the failures should be import paths and small type errors,
not logic.
