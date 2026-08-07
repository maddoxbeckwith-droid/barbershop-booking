# Design pass — one system, applied everywhere

```bash
cd frontend && npm install && npm run build
```

`npm run build` is the check that matters here. See "What I couldn't verify".

---

## The audit found four things, and the first one was mine

I ran the audit before designing anything. Results:

| Finding | Detail |
|---|---|
| **The type scale did nothing** | `index.css` carries a fluid `clamp()` scale on `h1/h2/h3`. Pages overrode it **42 times** — `text-3xl` ×22, `text-4xl` ×14. So the "system" was decorative and every screen set its own sizes. My fault, from the earlier polish round. |
| **8 page-header implementations** | Every owner screen hand-rolled its own title block. |
| **`Stat` defined twice** | Separately, in `Dashboard.tsx` and `OwnerAnalytics.tsx`. Guaranteed to drift. |
| **6 section rhythms** | `py-8` / `py-12` / `py-14` / `py-16` / `py-20` / `py-12 sm:py-16`, despite a `.section` class existing. |

All four are now zero. `grep` for hand-set heading sizes returns nothing.

---

## The design decision worth arguing with

Your brief pins the palette and the faces, so those stay. Where I had
freedom was structure and the signature — and I made one real change.

**The barber pole is the obvious answer for a barbershop**, the way a
scissors icon would be. Applying the skill's own test — would I arrive
here from a cold prompt? — yes, immediately. So it keeps its place only
where it's *structural*: the booking progress bar, where it genuinely
encodes progress. It is not decoration anywhere.

**The second motif comes from the actual subject: the price list on the
wall.** Ruled rows, service left, price right, hairline between. It's
the one piece of shop furniture that hasn't changed in a century, and
it's the true shape of nearly every name→value pair in this product:

- services and prices
- opening hours
- a booking summary
- a barber's takings
- an analytics figure (the same row, stood upright — that's `.stat`)

So `PriceList` / `PriceRow` became the structural device instead of five
different table treatments. Tabular figures throughout, because without
them the right-hand column jitters as digits change and it stops reading
as a printed list. Optional leader dots on wider screens, hidden below
`sm` where they'd have no room to read as dots.

That's a device that encodes something true about the content rather
than decorating it, which is the bar the skill sets for structural
devices.

---

## New shared primitives

`components/ui.tsx` — built because the audit found duplicates, not
speculatively:

- **`PageHeader`** — eyebrow / title / one line of plain explanation /
  optional action. Replaces the 8 hand-rolled versions.
- **`SectionHeading`** — the same, one level down.
- **`Stat`** — one figure, one label, tabular numerals. `tone="brass"`
  for the number the page exists for, `tone="alert"` for the one that
  needs acting on. Replaces both local copies.
- **`PriceList` / `PriceRow`** — the wall list.

`index.css` — `.h-hero` / `.h-page` / `.h-section` / `.h-card` let a
page say **what** a heading is instead of how big. Size lives in one
place; every screen inherits the same rhythm.

`.h-hero` is used exactly once, on the landing hero. The public page is
the only place that earns type that large.

---

## Removing one accessory

Per the skill's Chanel note, three things came out rather than went in:

1. **The second hero glow.** There were two blurred orbs, brass and
   moss. One light source reads as *lit*; two reads as *decorated*.
2. **Four independent `animate-fade-up`s in the hero** became one
   staggered sequence (0 / 60 / 120 / 180ms). Scattered effects are
   specifically what makes a page read as AI-generated; an orchestrated
   moment lands harder.
3. **The floating trust row** got ruled dividers, so it belongs to the
   same object family as everything else.

---

## Legal pages

Numbered table of contents on Terms and Privacy, built from each
document's own clause titles so it can't fall out of sync.

Numbering is normally the lazy structural device — but legal text is one
of the few places it carries real information, because **clause 5 is a
thing you cite**. It passes the test. Rendered with the same ruled-row
treatment as everything else.

---

## A subtle bug I introduced and then caught

The hero's staggered entrance uses inline `animation: 'fade-up …'` to
get per-element delays. Tailwind only emits its `@keyframes fade-up`
while an `animate-fade-up` **utility** survives somewhere in the source.
Exactly one usage was left. If that were ever deleted, the keyframe
would vanish and the hero would silently stop animating — no error,
no warning.

`@keyframes fade-up` is now declared explicitly in `index.css`.

---

## What I verified

- hand-set heading sizes: **42 → 0**
- duplicate `Stat` definitions: **2 → 0**
- every CSS class referenced in TSX exists in `index.css` (17 new ones checked)
- zero unresolved imports, zero missing named or default exports
- no component used without being imported
- backend untouched, every `.js` still parses

## What I couldn't verify

**`npm run build`.** The npm registry is blocked in my sandbox — I can't
install, typecheck, or bundle. And I still can't see a pixel.

I also tried four different heuristics to check JSX tag balance and
**all four gave false positives** — they choke on TypeScript generics
(`useState<Booking[]>`), `style={{...}}` nested braces, fragments, and
apostrophes in JSX text. I stopped rather than keep trusting a broken
check, and read the one edit I was least sure about directly instead.

So: **`npm run build` is the real gate.** If it fails, the likely
culprits in order:

1. `pages/OwnerAnalytics.tsx` — the biggest structural edit (removed
   two local components, swapped two tables for price lists)
2. `pages/LandingPage.tsx` — hero surgery
3. `components/LegalShell.tsx` — new TOC block

Everything else was single-attribute substitution, which can't unbalance
JSX.

**And 375px is still unlooked-at.** Every round I've flagged this; it
remains the honest gap. Chrome DevTools responsive mode on the landing
page, dashboard and analytics is twenty minutes that would catch more
than anything I can do from here.

---

## Not done

I touched the shared layer and the pages where the audit found real
duplication: Dashboard, Analytics, the legal pages, the landing hero.
**ShopSettings, StaffManager, ServicesManager, BookingsCalendar,
HoursManager and StaffDiary inherit the improvements** through `.card`,
`.btn-*`, `.field` and the type scale — but they don't yet use
`PageHeader` or `PriceList`, so their headers are still bespoke markup
even though they now render at consistent sizes.

That's the obvious next pass, and it's mechanical.

```bash
git checkout dev && git add . && git commit -m "design: unified type scale, shared page primitives, price-list motif"
git push origin dev
```
