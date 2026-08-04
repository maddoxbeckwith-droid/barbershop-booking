# Gmail SMTP for lead notifications

## The one thing that decides whether this works

**`EMAIL_PASSWORD` must be a Google App Password, not your Gmail
password.** Google switched off plain-password SMTP for consumer
accounts in May 2022. Your normal password returns:

```
535-5.7.8 Username and Password not accepted
```

Getting one:

1. **Turn on 2-Step Verification** — myaccount.google.com/security
   App Passwords do not appear as an option until 2FA is on. This is
   where most people get stuck: they search for the App Passwords page,
   find nothing, and conclude Google removed the feature.
2. myaccount.google.com/apppasswords
3. Generate one. Google shows it as `abcd efgh ijkl mnop`.
4. Paste it into `EMAIL_PASSWORD` — spaces and all. The code strips
   them, because pasting it verbatim is the second most common failure.

An app password is exactly **16 characters**. `npm run email:test` warns
you if yours isn't.

---

## Setup

```bash
npm install          # picks up nodemailer
```

`.env` (and Railway variables):

```
EMAIL_SERVICE=gmail
EMAIL_USER=Hnm44bs@gmail.com
EMAIL_PASSWORD=<16-char app password>
EMAIL_FROM_NAME=Chair
LEADS_EMAIL=Hnm44bs@gmail.com
```

Then, **before touching the form**:

```bash
npm run email:test
```

It prints the config it found, verifies the SMTP credentials, sends one
real message, and on failure prints the exact SMTP error with what to do
about it. This separates "is email configured" from "is the form
working" — two different bugs that look identical from the outside.

```
Config
  EMAIL_USER      Hnm44bs@gmail.com
  EMAIL_PASSWORD  set, 16 chars
  LEADS_EMAIL     Hnm44bs@gmail.com
  sending to      Hnm44bs@gmail.com

Verifying transport…
  OK  mode=smtp — authenticated as Hnm44bs@gmail.com

Sending…
  SENT  via smtp (<...@gmail.com>)
```

The API also verifies at boot and prints `Email: smtp — authenticated
as …`, or a loud box if it can't.

---

## How it's wired

Transport priority — **Gmail SMTP → Resend → console**:

- `EMAIL_USER` + `EMAIL_PASSWORD` set → Gmail SMTP
- otherwise `RESEND_API_KEY` set → Resend
- otherwise → bodies print to the log, nothing sends, the booking flow
  still works offline

This means **your booking confirmations start sending too**, not just
leads. They've been printing to the console this whole time unless you
set a Resend key. See the caveat at the bottom.

Details worth knowing:

- **Port 587 uses `secure: false` + `requireTLS: true`.** That's
  STARTTLS — connect in plain text, then upgrade. `secure: true` belongs
  to port 465. Setting `secure: true` on 587 hangs until timeout, which
  is a very confusing five minutes.
- **Timeouts are set explicitly** (10s connect, 20s socket). Without
  them an unreachable SMTP host hangs the request until Node's default,
  which is effectively forever — the leads form would spin.
- **`replyTo` is the lead's address.** Hit Reply in your inbox and
  you're writing to them, not to yourself.
- **A plain-text alternative is generated** from the HTML. Without one,
  Gmail and Outlook score the message worse for spam.
- **`nodemailer` is required lazily inside a try/catch.** If it's ever
  missing, email degrades to console and the API still boots and takes
  bookings. A missing mail library should not take a booking system down.
- **The From address is always `EMAIL_USER`.** Gmail won't let you send
  as an address you don't own — it rewrites the header. Setting
  `EMAIL_FROM` to something else just makes the header you set and the
  header the recipient sees disagree, which hurts deliverability.
  `EMAIL_FROM_NAME` sets the display name, which is the part you can
  actually control.

---

## The leads endpoint

You asked for it in `src/routes/public.js`. It's in
`src/routes/directory.js` for the reason from last round: `public.js`
opens with `router.use('/:slug', resolveTenant)` and is mounted at
`/api/shop`, so anything added there becomes `/api/shop/<x>` and gets
tenant-resolved first.

The behaviour is exactly what you specified — validate, save, email,
return. Response message updated to `"Thanks! We'll be in touch."`

The row commits **before** the email is attempted. A dead SMTP
connection must never cost you a lead or show the person an error.

---

## Errors it translates for you

Raw SMTP errors are unreadable. These get a plain-English cause attached
in the log and in `npm run email:test`:

| Error | What it means |
|---|---|
| `535` / `Username and Password not accepted` | Using your account password, not an app password |
| `534` / `Application-specific password required` | 2FA is on, Google wants an app password |
| `ETIMEDOUT` / `ECONNREFUSED` / `Greeting never received` | Can't reach smtp.gmail.com:587 — the host may block outbound SMTP |
| `wrong version number` / `SSL routines` | Port/TLS mismatch — 587 needs `secure:false`, 465 needs `secure:true` |
| `Daily user sending limit exceeded` | Gmail's ~500/day cap |

---

## Two things to know before this goes to real customers

**1. Railway may block outbound SMTP.** Plenty of hosts do, to stop
their IPs being used for spam. If `npm run email:test` passes locally
and fails on Railway with a timeout, that's what happened. The fix isn't
more debugging — it's Resend, which is plain HTTPS and can't be
firewalled the same way. The code already falls back to it: set
`RESEND_API_KEY` and clear `EMAIL_USER`, no code change.

**2. Sending customer booking confirmations from a personal Gmail is a
short-term move.** Three reasons, none urgent today:

- Gmail caps a free account near **500 messages/day**. Fine now; not
  fine at twenty shops.
- Customers see `Hnm44bs@gmail.com` as the sender on a confirmation for
  a barbershop they've never heard of. It looks like a scam.
- Gmail appends "via gmail.com" and you can't authenticate a domain you
  don't own, so deliverability is worse than a proper provider.

For leads — you emailing yourself — none of that matters, and Gmail is
the right call. For customer email, move to Resend or Postmark with your
own domain before launch. It's an env var swap.

---

## Verified / not verified

**Verified here:** every backend file parses, `package.json` is valid,
the transport priority chain behaves correctly across six configurations
(SMTP only, user-without-password, password-without-user, Resend only,
both set, neither), and the app-password space-stripping turns
`"abcd efgh ijkl mnop"` into 16 characters.

**Not verified:** npm is blocked in my sandbox, so I could not install
nodemailer or open a real SMTP connection. The transport config is
written from the documented Gmail requirements, not from a connection I
watched succeed. `npm run email:test` is the thing that proves it, and
it's one command.

Most likely to bite: the app password (turn 2FA on first), then Railway
blocking outbound SMTP.

---

## Push

```bash
git checkout dev
git add .
git commit -m "feat: Gmail SMTP for lead notifications"
git push origin dev
```

Check nothing leaked first — this must return nothing:

```bash
git grep -n "EMAIL_PASSWORD=." -- ':!.env.example'
```

I can't push from here.
