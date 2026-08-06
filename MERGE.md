# Resolving dev → main

## The short version

**Don't resolve eight conflicts by hand — the drop attached to this is
already the merged result.**

I built both feature sets sequentially in one working tree, so it holds
the union of everything: Gmail SMTP, FLOBOOKIT branding, the Railway
fixes, the shop directory and leads form, **and** analytics, password
reset, password strength, Terms, Privacy and Support.

I verified that rather than assuming it — 59 checks, every conflicted
file confirmed to contain both sides. Output at the bottom.

```bash
cd ~/Desktop/barbershop
git checkout main
git merge dev                      # produces the 8 conflicts

# unzip the drop somewhere, then copy it OVER the top.
# -R and no rm: files I never shipped (reviews.js, seed.js, README)
# stay exactly as they are.
cp -R /path/to/barbershop/. .

chmod +x verify-merge.sh && ./verify-merge.sh
```

`verify-merge.sh` refuses to pass if a conflict marker survived, if any
feature from either branch went missing, or if the frontend doesn't
build. **Run it before you commit, not after.**

Then:

```bash
git add -A
git commit                         # keeps the merge commit
npm run db:setup && npm run db:doctor   # expect 16 tables
./test.sh
git push origin main
```

---

## If you'd rather resolve by hand

The correct answer for every conflicted file is **union, not either
side**. Neither branch's version is a superset. Specifics:

| File | main brings | dev brings | Resolution |
|---|---|---|---|
| `src/services/email.js` | Gmail SMTP transport, `sendLeadNotification` | `sendPasswordReset` | Keep both. **Watch `module.exports`** — both branches edited it, and dropping an export is a runtime crash, not a build error. All four functions must be listed. |
| `db/schema.sql` | `leads` table, `tenants.is_listed`, `custom_reviews` | `password_reset_tokens` | Keep all four objects. Order doesn't matter, they're all `IF NOT EXISTS`. |
| `db/doctor.js` | `leads:`, `custom_reviews:`, `is_listed` in the tenants column list | `password_reset_tokens:` | Keep all entries in the `REQUIRED` map. |
| `package.json` | `nodemailer`, `email:test` script | (no new deps) | Keep main's. Confirm `multer`, `nodemailer` and `pg` all survive, and that the `check` script lists `src/lib/validation.js`. |
| `frontend/src/lib/api.ts` | `DirectoryShop`, `LeadInput`, `CustomReview` | `Analytics` | Keep all four type blocks. They don't overlap. |
| `frontend/src/App.tsx` | `/` → `LandingPage` | `/owner/analytics`, `/reset-password`, `/request-password-reset`, `/terms-and-conditions`, `/privacy-policy`, `/support` | Keep every route. Then check for **duplicate `path=`** — that's the one thing a careless union produces, and the second copy is silently dead. |
| `test.sh` | sections 2b, 9b, 9c | section 9d | Keep all four sections. |
| `frontend/src/pages/LandingPage.tsx` | **add/add — see below** | | |

### The add/add one is the dangerous one

Both branches created `LandingPage.tsx`, so git has no common ancestor
and shows you two whole files. Concatenating them gives you **two
`Footer` definitions** and a duplicate-identifier build error — or
worse, it compiles and renders the wrong footer with no legal links.

Correct resolution: take main's LandingPage, **delete its local
`function Footer()`**, and import the shared one:

```tsx
import Footer from '../components/Footer';
```

`verify-merge.sh` checks exactly this.

---

## Things that survive a bad merge silently

These are why the script exists. All four compile fine and are wrong:

1. **A lost `module.exports` entry in `email.js`.** Runtime crash on the
   first password reset, weeks later.
2. **A duplicate route in `App.tsx`.** React Router takes the first
   match; the second is dead and you won't notice which.
3. **A duplicate key in `package.json`.** Last one wins, silently.
4. **Two `Footer` definitions in LandingPage.** Either a build error or
   the wrong footer — no legal links, which is the thing you added them
   for.

---

## What I could and couldn't verify

**Verified here — 59 checks, 0 failures:**

- no conflict markers anywhere
- all 21 markers of main's features present
- all 25 markers of dev's features present
- no duplicate `Footer`, no duplicate routes, both `package.json` files
  valid JSON, all four email exports intact
- **`node --check` passes on every backend `.js` file** — that's your
  `node -c src/server.js`, run across the whole backend

**Could not verify:** `npm run build`. The npm registry is blocked in my
sandbox, so recharts has never been installed or compiled here. That's
section 6 of `verify-merge.sh` and it runs on your machine — it does
both `tsc --noEmit` and `npm run build`, and fails loudly with the first
25 lines of the error.

**recharts is the most likely thing to break the build.** It's the only
dependency added by either branch that I've never compiled.

**I also can't push.** Commands are above.

One suggestion on `git push origin main`: keep it a **merge commit**
rather than force-pushing. If something is wrong you want
`git revert -m 1` available, and force-pushing main removes that option.

---

## Verification output

```
1. Conflict markers            no markers anywhere
2. Features from MAIN          21/21 present
3. Features from DEV           25/25 present
4. Merge hazards               9/9 clean
5. Backend compiles            every .js parses, test.sh parses
--------------------------------------------------
59 passed, 0 failed   (section 6, the build, runs on your machine)
```
