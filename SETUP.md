# Start here

Two parts. Backend must be running before the frontend is any use.

## What you need first

- **Node.js** — you already installed this
- **PostgreSQL** — probably not installed yet. On a Mac:
  ```
  brew install postgresql@16
  brew services start postgresql@16
  ```
  No Homebrew? Get the installer at postgresapp.com — download, drag to
  Applications, open it, click Initialize. Easier than the terminal route.

## 1. Backend

Open Terminal. One command at a time, waiting for each to finish.

```
cd ~/Desktop/barbershop
npm install
cp .env.example .env
createdb barbershop
npm run db:setup
npm run dev
```

Working when you see: `API listening on :4000`

**Leave this window open.** Closing it stops the server.

### Your .env

Open `.env` (in a text editor) and set two things:

```
JWT_SECRET=any-long-random-string-you-invent
GOOGLE_PLACES_KEY=your-google-key
```

The Google key goes HERE, on the backend — not in the frontend. Anything
in the frontend gets shipped inside the JavaScript every visitor
downloads, where anyone can read it. Leave it blank for now if you want;
the site works fine without reviews.

## 2. Frontend

Open a **second** Terminal window. Leave the first one running.

```
cd ~/Desktop/barbershop/frontend
npm install
cp .env.example .env
npm run dev
```

Working when you see a line with `http://localhost:5173`

## 3. Set up a test shop

The app is empty until a shop exists. In your browser:

1. `http://localhost:5173/owner/login`
2. **Set up a new shop** — shop name, web address (`fetcham-barbers`),
   your email, a password of 8+ characters
3. **Barbers** → add one → tick the days they work → Save
4. **Price list** → add a service → Save
5. **Opening hours** → check them, Save
6. **Shop details** → set a barber password at the bottom

Then open `http://localhost:5173/shop/fetcham-barbers` and book yourself
in. The confirmation email prints into the **backend** Terminal window —
it isn't really sent until you add an email key.

Check `/owner/calendar` and the booking is there.

## Google reviews

1. In Shop details, paste the shop's **Google Place ID**
   (find it: developers.google.com/maps/documentation/places/web-service/place-id)
2. Make sure `GOOGLE_PLACES_KEY` is in the backend `.env`
3. Restart the backend (Ctrl+C, then `npm run dev`)

Reviews appear under the price list. Cached for 24 hours — Google bills
per call.

Google only exposes five reviews and won't let you filter or reorder
them. A shop with bad reviews will show bad reviews. Worth telling a
customer before you switch it on for them.

## When something breaks

**`command not found: npm`** — Node isn't installed. nodejs.org, LTS version.

**`command not found: createdb`** — PostgreSQL isn't installed or isn't
running. See the top of this file.

**`Cannot find module`** — you're in the wrong folder, or `npm install`
hasn't been run in that folder. Check with `pwd`.

**Frontend loads but nothing works** — the backend window has stopped.
Look at it for a red error.

**Port already in use** — an old server is still running. `pkill -f "node --watch"`
then start again.

## Not verified

The frontend has never been installed or run — it was written in an
environment with no network access, so `npm install` couldn't be tested.
Expect to hit a few errors on first run. Send me the exact error text and
I'll fix it.
