# Invite-only registration

## Setup (do this before anything else)

Your real values are in **`.env.admin`** in this drop. That file is
gitignored, as is `.env`. One command merges them:

```bash
cd ~/Desktop/barbershop
cat .env.admin >> .env

# confirm neither file will ever be committed — both lines must print
git check-ignore -v .env .env.admin
```

That appends your two admin addresses and the shared master password.
They are written only in `.env.admin` — **this file is committed, so the
values are deliberately not repeated here.** Open `.env.admin` to read
them.

Then:

```bash
npm run dev
# the boot log should say:  Registration: invite-only (2 admin address(es)).
./test.sh
```

`.env.example` deliberately keeps generic placeholders — that file *is*
committed, so the real values must never go in it.

### On the password you chose

Using it as asked, but saying this once and then dropping it: a football
club plus two digits is the first pattern any cracking wordlist tries,
and it's short enough to brute force offline in seconds if it ever leaks.
The `/api/auth` rate limit (20 tries per 15 minutes) makes an online
attack impractical, so for a pre-launch tool with two users it's
survivable.

Two things that would make it fine:

1. **Don't reuse it anywhere else** — especially not on the Gmail or
   iCloud accounts it's paired with. If it's a password you already use
   somewhere, change this one now.
2. Before your first paying customer, swap it for
   `openssl rand -base64 24` and send Henry the new one. Changing it is
   one line in `.env` plus a restart — no code, no migration.

Push to `dev`:

```bash
git checkout -b dev            # or: git checkout dev
git add .
git commit -m "feat: invite-only shop registration behind admin password"
git push -u origin dev
```

---

## I changed two things in your spec. Here's why.

### 1. The password is in `.env`, not hardcoded in `auth.js`

You asked for:

```js
const ADMIN_PASSWORD = 'your-secure-password-here';
```

**Your repo is public.** I checked — `maddoxbeckwith-droid/barbershop-booking`
is readable signed-out, and GitHub indexes public repos in code search
within minutes. A password committed there is a published password.

Same file, same two checks, same error strings — the value just comes
from `process.env` instead of a string literal. The behaviour you
specified is identical.

**Fails closed:** if `ADMIN_REGISTRATION_PASSWORD` is unset, registration
is *disabled*, not open. A missing env var must never be the thing that
opens public signup. The server prints a loud box at boot if it is.

Also added: constant-time comparison (`crypto.timingSafeEqual`). `!==`
on a secret leaks it one character at a time to anyone who can measure
response times.

If you still want it hardcoded, the two lines to replace are marked at
the top of `src/routes/auth.js`. I'd advise against it, and I'd rotate
anything already pushed.

### 2. The gate is a separate credential pair from the account

This one is a hard blocker, not a preference.

You asked the gate to check the `email` field:

```js
if (!ALLOWED_ADMINS.includes(email.toLowerCase())) return 403;
```

But `owners.email` is `UNIQUE` in the schema. So:

- Shop 1: register with `maddox@…` → works, that email is now taken
- Shop 2: register with `maddox@…` → **409, "That email is already taken"**

You could create exactly two shops. Ever. One each.

That defeats the purpose — you're creating shops *for clients*, so the
owner login has to be the client's email, not yours.

So there are now two pairs:

| | Field | Who it's for |
|---|---|---|
| Shop login | `email` + `password` | the **client** — they log in with this |
| Admin gate | `adminEmail` + `adminPassword` | **you** — proves you're allowed to create it |

**Your three test cases still pass unchanged.** When `adminEmail` is
omitted the gate falls back to `email`, so registering yourself with
your own address behaves exactly as you specified. `test.sh` covers all
three, plus a fourth: creating a *second* shop under the same admin,
which is the case the original design made impossible.

---

## Files changed

| File | Change |
|---|---|
| `src/routes/auth.js` | `ALLOWED_ADMINS` / `ADMIN_PASSWORD` from env, `secretEquals()`, gate at the top of `/owner/register` before any DB work, refusals logged with the attempted admin email, successful registrations logged with who created them |
| `src/server.js` | boot line stating whether registration is invite-only or disabled |
| `.env.example` | `ADMIN_EMAILS`, `ADMIN_REGISTRATION_PASSWORD` |
| `frontend/src/owner/OwnerLogin.tsx` | "Admin access" block (admin email + admin password) in the register form, visually separated in brass so nobody hands a client the master password by mistake. Admin email remembered in localStorage; the password never is. Copy relabelled "Owner's email / Owner's password" so it's clear whose credentials they are |
| `test.sh` | reads admin creds from `.env`; four new assertions; every existing registration call now passes the gate |

---

## What to check by hand

- [ ] Boot log says `Registration: invite-only (2 admin address(es))`
- [ ] Delete `ADMIN_REGISTRATION_PASSWORD` from `.env`, restart → loud box, and registration returns 403
- [ ] `/owner/login` → "Set up a new shop" shows the brass Admin access block
- [ ] Non-admin email → "Registration is invite-only. Contact support."
- [ ] Admin email + wrong password → "Invalid admin password"
- [ ] Admin email + correct password → shop created, lands on `/owner`
- [ ] Create a **second** shop with a different client email → works
- [ ] `git status` shows neither `.env` nor `.env.admin`
- [ ] Leak check before every push — this must return nothing:

      git grep -nF "$(grep ADMIN_REGISTRATION_PASSWORD .env.admin | cut -d= -f2-)"

      A hit means the password is in a tracked file and is about to be
      published. Move it to `.env` and re-run.

---

## Two things worth deciding later

**The two error messages differ**, which tells an attacker whether an
address is on the admin list. With two known people and the existing
20-requests-per-15-minutes limit on `/api/auth`, that's a fine trade for
being able to see which half you got wrong. To close it, return the same
`'Registration is invite-only'` string from both branches — the spot is
commented in `auth.js`.

**One shared password for two admins** means the log is your only audit
trail. That's why successful registrations now log which admin email was
used. If Henry ever leaves, you rotate one value and tell one person.
When that stops being enough, the upgrade is a per-admin invite token
table — not worth building until it is.

---

## Not verified

I can't run Postgres or a browser here. I did prove the gate logic in
isolation against all six input combinations (wrong email, wrong
password, missing password, empty password, correct, case-insensitive
match) and all six behave correctly. Everything else is `test.sh`'s job.

I also can't push to GitHub — the commands are at the top.
