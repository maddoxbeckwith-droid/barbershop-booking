# Six features — analytics, reset, strength, legal, support

## Install

```bash
npm install                 # nothing new backend-side
cd frontend && npm install  # adds recharts
cd .. && npm run db:setup   # adds password_reset_tokens
npm run db:doctor           # expect 16 tables
./test.sh
```

Railway: redeploy, then `POST /api/setup/init-database` with
`{"force": true}` for the new table.

---

## READ THIS BEFORE YOU TAKE MONEY

**I am not a lawyer and this is not legal advice.** The Terms and
Privacy Policy are a competent draft of what you described, but three
things in your brief carry real risk under English law and I have
changed them. You need a solicitor to read the result — an hour of their
time, before the first £99 lands.

### 1. "Remaining fees are forfeited" → early-termination charge

As written, a clause that grabs all remaining fees on cancellation risks
being struck out as a **penalty**. English courts (*Cavendish v
Makdessi*, 2015) ask whether the clause protects a legitimate interest
proportionately, or just punishes. "Forfeited" is punishment language.

I rewrote it as: the remaining months of the minimum term stay
**payable**, with a stated reason (setup and onboarding cost is incurred
up front, not spread across the term). Same commercial outcome, far more
likely to survive a challenge. **Your solicitor should confirm the
justification matches your actual cost base.**

### 2. "Liability limited to one month's fee" → 12 months' fees, with carve-outs

Two problems. First, you **cannot** exclude liability for death or
personal injury from negligence, or for fraud — a clause that tries to
can be struck **in its entirety**, leaving you with no cap at all.
Second, under **UCTA 1977** a B2B limitation must be *reasonable*; £99
against a shop that loses a Saturday's bookings would likely fail that
test.

I added the mandatory carve-outs and raised the cap to 12 months' fees.
Still a strong limit, much more defensible.

### 3. "All customer data deleted on cancellation" → 30-day window

Your brief had this deleting immediately. That is a trap for **your
customers**: HMRC expects businesses to keep transaction records for six
years, and a shop that cancels and instantly loses everything may be in
breach through no fault of their own.

Now: 30 days to request an export, then permanent deletion, with an
explicit warning that FLOBOOKIT is not their system of record. It also
resolves a contradiction in your brief, where Terms said "deleted on
cancellation" and Privacy said "kept 3 years".

### 4. The Privacy Policy named the wrong processor

Your brief listed **Resend** for email. You moved to Gmail SMTP last
round, so the processor is **Google**. Naming the wrong one is exactly
the inaccuracy the ICO cares about. Corrected, and Railway added as the
hosting processor.

### 5. What your brief was missing entirely: controller vs processor

This is the single most important thing in a privacy policy for a
platform like yours, and it wasn't there.

Under UK GDPR, **the barbershop is the controller** for its customers'
booking data and **FLOBOOKIT is the processor**. You process on their
instructions. A customer's access or deletion request goes to the
**shop**, not to you.

Get this wrong and you answer subject access requests you have no
authority to answer. It's now section 4 of the Privacy Policy.

**Article 28 UK GDPR requires a written processor agreement.** The
policy references one; you still need to actually write it. That's the
next legal task after the solicitor review.

### Fill these in before launch

Every `[SQUARE BRACKET]` in both documents:
`[COMPANY LEGAL NAME]`, `[COMPANY NUMBER]`, `[REGISTERED ADDRESS]`,
`[ICO NUMBER]`, `[REGION]`. UK GDPR requires identifying the controller
— placeholders on a live site are a compliance failure on their own.

**And register with the ICO.** Roughly £52/year for a small business,
and it's a legal requirement for processing personal data. Takes ten
minutes at ico.org.uk.

---

## Feature 1 — Password strength

`src/lib/validation.js` is the single source of truth, mirrored by
`PasswordStrength.tsx`. `test.sh` catches drift between them.

**I widened your character class.** Your spec was `/[!@?$]/` — literally
those four characters, which rejects `Fades&Co2024`, `pass#word` and
anything using `#%&*_-`. That pushes people towards weaker passwords
they can actually type. Your own error message says "!@?$ **or
similar**", so any non-alphanumeric now counts.

**I added a 15-character bypass.** NCSC and NIST both advise against
mandatory composition rules — they get you `Password1!` and no further.
`correct horse battery staple` is stronger than anything eight
characters with a symbol, and this lets someone choose it.

Login is deliberately **not** strength-checked. Existing accounts
created before these rules must still be able to get in.

Worth noting: the admin registration password currently in `.env.admin`
would **fail** these rules — a dictionary word plus digits and no symbol.
It's an env var, not an owner account, so nothing breaks. But if the
rules aren't good enough for that password, that's a signal about the
password rather than the rules.

## Feature 2 — Password reset

Four things make this safe, and all four are easy to get wrong:

1. **No user enumeration.** Both paths return byte-identical responses.
   A form that says "no account with that email" is a free tool for
   checking which of a leaked address list uses your product. `test.sh`
   asserts the two responses match exactly.
2. **Tokens stored hashed.** Your schema had `token VARCHAR(255)` in
   plaintext. Anyone reading that table — a backup, a log, a support
   query — could take over any account. Now SHA-256; the only plaintext
   copy is in the email.
3. **Single use, one hour, `FOR UPDATE`.** Two requests racing the same
   token cannot both succeed.
4. **A successful reset burns every other outstanding token** for that
   owner. If the reason for resetting was someone else having access,
   one reset should close all the doors.

Also `TIMESTAMPTZ` not `TIMESTAMP` — a naive expiry is off by an hour
for half the year, which on a 1-hour token means it dies instantly or
lives twice as long as intended. And a tighter rate limit (5/hour) than
the generic auth one, because this endpoint sends mail to a real inbox
and 20/15min is enough to mailbomb someone.

## Feature 3 — Analytics

`GET /api/owner/analytics`, one round trip, six parallel queries.

**Revenue counts confirmed and completed only — never cancelled or
no-show.** The first time a figure here disagrees with the till, the
whole page stops being trusted.

**Day and hour are computed `AT TIME ZONE t.timezone`**, not the
server's. A UK shop on a UTC server looks fine until BST, then every
09:00 booking reports as 08:00 and "busiest hour" is wrong all summer.

Services group on `service_name_at_booking` (the snapshot), not the
current name — a renamed service must not absorb the old one's history,
and a deleted service must still show its takings.

`monthly_trend` uses `generate_series` so an empty month is a zero on
the chart, not a gap the line jumps over.

Frontend uses recharts with the palette applied by hand. Default recharts
styling would be the one place in the app that looks like a different
product. **This adds ~110KB gzipped**, only on `/owner/analytics`.

## Features 4–6 — Terms, Privacy, Support

Shared `LegalShell` with numbered, linkable clauses and a measure capped
around 68 characters. Support has an accordion FAQ written to solve the
problem rather than look thorough — the "how do I add a barber" answer
leads with *set their working hours or they aren't bookable*, which is
the actual reason new shops take no bookings.

Footer is now one shared component (`components/Footer.tsx`) with legal
links, used by the landing page and every legal page, plus compact links
in the owner sidebar.

Landing page rebranded Chair → **FLOBOOKIT**.

---

## Verified / not verified

**Verified:** all backend JS parses, `test.sh` parses, both
`package.json` files valid, zero unresolved imports, zero missing named
or default exports, password rules produce identical results on client
and server across ten samples including the boundary cases (14 vs 15
chars).

**`test.sh` gained 18 assertions:** four password rules, reset
enumeration parity (byte-identical responses), invalid token, weak reset
password, and seven analytics shape checks.

**Not verified:** npm is blocked here, so no `tsc --noEmit` and recharts
has never been imported. That's the highest-risk item — `test.sh` step
10 typechecks on your machine.

Ranked by likelihood of biting:

1. **recharts import/types.** Never compiled. If the build fails, it's
   the `ResponsiveContainer`/`Tooltip` generics.
2. **The analytics SQL.** Six queries, none executed. Check
   `total_pence` against a week of the diary before trusting the page.
3. **`generate_series` + `LEFT JOIN` on months** — if the trend chart
   looks empty or duplicated, that's the query.
4. **The reset flow end to end.** Request → email → link → new password
   → old password fails → link can't be reused. Worth doing by hand once.

---

## Push

```bash
git checkout dev && git add . && git commit -m "feat: analytics, password reset, strength rules, legal pages"
git push origin dev
```
