import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useSearchParams, Link, useNavigate } from 'react-router-dom';
import { api, ApiError, assetUrl } from '../lib/api';
import type { Service, Slot, Booking, ShopPayload } from '../lib/api';
import { money, duration, dayjs, DAY_SHORT, looksLikeEmail, fmt } from '../lib/format';
import { Spinner, ErrorNote, Empty, Field } from '../components/ui';

const STEPS = ['Barber', 'Service', 'Day', 'Time', 'Details'] as const;

/**
 * THE BOOKING FLOW — five steps, one screen each.
 *
 * Fixed here:
 *  - `useEffect` for the shop load referenced `params` but only listed
 *    `slug` as a dependency; React's lint rule was off so it shipped.
 *  - No cleanup on the slot/service fetches. Clicking quickly through
 *    days raced two requests and the slower (older) response won, so
 *    the grid showed the wrong day's times. Each effect now ignores a
 *    response if its inputs changed while it was in flight.
 *  - Email was only checked for non-emptiness, so `bob` reached the
 *    server and came back as a red 400 after the customer had filled
 *    the whole form.
 *  - Times were rendered in the BROWSER's timezone, not the shop's.
 *  - There was no loading state on the shop fetch failing mid-flow.
 *
 * NEEDS TESTING: complete a booking end-to-end; then repeat and, at the
 * final step, take the same slot from a second browser first — expect
 * the friendly "just taken" message and a bounce back to step 4.
 */
export default function BookingFlow() {
  const { slug } = useParams<{ slug: string }>();
  const [params] = useSearchParams();
  const navigate = useNavigate();

  const preselectedStaff = params.get('staff');

  const [data, setData] = useState<ShopPayload | null>(null);
  const [step, setStep] = useState(preselectedStaff ? 1 : 0);

  const [staffId, setStaffId] = useState<string | null>(preselectedStaff);
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);

  const [services, setServices] = useState<Service[] | null>(null);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  /** Bumped to force a slot refetch after someone else takes a slot. */
  const [slotNonce, setSlotNonce] = useState(0);

  const [form, setForm] = useState({ name: '', email: '', phone: '', notes: '' });
  const [touched, setTouched] = useState({ name: false, email: false });

  // ---- load the shop once ----
  const loadShop = useCallback(() => {
    setFatal(null);
    api<ShopPayload>(`/api/shop/${slug}`)
      .then(setData)
      .catch((e: Error) => setFatal(e.message));
  }, [slug]);
  useEffect(loadShop, [loadShop]);

  // ---- services this barber offers ----
  useEffect(() => {
    if (!staffId) return;
    let stale = false;
    setServices(null);
    api<{ services: Service[] }>(`/api/shop/${slug}/staff/${staffId}/services`)
      .then((d) => { if (!stale) setServices(d.services); })
      .catch((e: Error) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [staffId, slug]);

  // ---- times for the chosen day ----
  useEffect(() => {
    if (!staffId || !serviceId || !date) return;
    let stale = false;
    setSlots(null);
    setError(null);
    api<{ slots: Slot[] }>(
      `/api/shop/${slug}/slots?staffId=${staffId}&serviceId=${serviceId}&date=${date}`
    )
      .then((d) => { if (!stale) setSlots(d.slots); })
      .catch((e: Error) => { if (!stale) { setError(e.message); setSlots([]); } });
    return () => { stale = true; };
  }, [staffId, serviceId, date, slug, slotNonce]);

  if (fatal) {
    return (
      <div className="mx-auto max-w-lg p-8">
        <ErrorNote onRetry={loadShop}>{fatal}</ErrorNote>
      </div>
    );
  }
  if (!data) return <div className="mx-auto max-w-lg p-8"><Spinner label="Loading the shop" /></div>;

  const { shop } = data;
  const tz = shop.timezone || 'Europe/London';
  const barber = data.staff.find((s) => s.id === staffId);
  const service = (services ?? data.services).find((s) => s.id === serviceId);

  // Next 21 days in the SHOP's timezone — a barber's booking horizon,
  // not a full year. Starting from "today in the shop's timezone" is
  // what stops a customer in another country being offered yesterday.
  const days = Array.from({ length: 21 }, (_, i) => dayjs().tz(tz).startOf('day').add(i, 'day'));

  const nameError = touched.name && form.name.trim().length < 2 ? 'Please enter your name' : null;
  const emailError = touched.email && !looksLikeEmail(form.email)
    ? 'That email address does not look right'
    : null;
  const canSubmit =
    !submitting && form.name.trim().length >= 2 && looksLikeEmail(form.email) && Boolean(slot);

  const submit = async () => {
    if (!slot || !canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await api<{ booking: Booking }>(`/api/shop/${slug}/bookings`, {
        method: 'POST',
        body: {
          staffId, serviceId, startsAt: slot.startsAt,
          customerName: form.name.trim(),
          customerEmail: form.email.trim(),
          customerPhone: form.phone.trim() || undefined,
          notes: form.notes.trim() || undefined,
        },
      });
      const token = res.booking.cancellation_token;
      if (!token) {
        // Should never happen; better than navigating to /booking/undefined.
        setError('Your booking was made, but we could not open the confirmation. Check your email.');
        setSubmitting(false);
        return;
      }
      navigate(`/shop/${slug}/booking/${token}`);
    } catch (e) {
      const err = e as ApiError;
      setError(err.message);
      // Slot taken while they were typing — send them back to pick again.
      if (err.status === 409) {
        setSlot(null);
        setSlots(null);
        setStep(3);
        // Force a refetch — the date hasn't changed, so bumping the
        // nonce is the only thing that re-runs the slots effect.
        setSlotNonce((n) => n + 1);
      }
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-chalk">
      {/* ---------------- STICKY HEADER + PROGRESS ----------------
          The barber-pole rail moved from a fixed edge strip into the
          progress bar itself. Same signature, but now it sits where the
          eye already is — a decorative rail down the left edge of a
          phone was invisible in practice and stole 12px of width.

          Numbered steps on desktop, a single "Step 2 of 5" line plus a
          filled bar on mobile. Five labelled circles do not fit at
          375px without shrinking the text below 16px. */}
      <header className="sticky top-0 z-30 border-b border-steel/15 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-4 px-5 py-3">
          <Link to={`/shop/${slug}`} className="label truncate hover:text-ink">
            ← {shop.shop_name}
          </Link>
          <span className="shrink-0 font-mono text-[13px] text-steel sm:hidden">
            Step {step + 1} of {STEPS.length}
          </span>
        </div>

        {/* desktop: labelled, clickable steps */}
        <ol className="mx-auto hidden max-w-lg items-center gap-1 px-5 pb-3 sm:flex">
          {STEPS.map((s, i) => {
            const done = i < step;
            const current = i === step;
            return (
              <li key={s} className="flex flex-1 items-center gap-1">
                <button
                  disabled={i > step}
                  onClick={() => setStep(i)}
                  aria-current={current ? 'step' : undefined}
                  className="group flex min-h-[44px] flex-1 flex-col items-center gap-1 disabled:cursor-default"
                >
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full font-mono text-xs transition-all duration-200 ${
                      current
                        ? 'bg-brass text-ink shadow-card'
                        : done
                          ? 'bg-ink text-chalk'
                          : 'bg-steel/15 text-steel'
                    }`}
                  >
                    {done ? '✓' : i + 1}
                  </span>
                  <span className={`text-[12px] ${current ? 'font-medium text-ink' : 'text-steel'}`}>
                    {s}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        {/* mobile: one bar, filled in barber-pole stripes */}
        <div className="h-1.5 w-full bg-steel/15 sm:hidden">
          <div
            className="pole h-full transition-all duration-500"
            style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
          />
        </div>
      </header>

      {/* Content column capped at ~500px: a booking step is a single
          decision, and a wide column makes it look like a form. */}
      <div className="mx-auto max-w-lg px-5 pb-24 pt-8">
        <div className="animate-fade-in">
          {/* ---- 1. BARBER ---- */}
          {step === 0 && (
            <section>
              <h1 className="font-display text-3xl sm:text-4xl">Who's cutting?</h1>
              {data.staff.length === 0 ? (
                <div className="mt-6">
                  <Empty title="This shop hasn't added any barbers yet, so there's nothing to book." />
                </div>
              ) : (
                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  {data.staff.map((b) => (
                    <button
                      key={b.id}
                      onClick={() => { setStaffId(b.id); setServiceId(null); setSlot(null); setStep(1); }}
                      className={`card-interactive flex items-center gap-4 p-4 text-left ${
                        staffId === b.id ? 'border-brass ring-2 ring-brass/25' : ''
                      }`}
                    >
                      <Avatar name={b.name} photo={b.photo_url} />
                      <div className="min-w-0">
                        <p className="font-medium">{b.name}</p>
                        {b.bio && <p className="clamp-2 text-sm text-steel">{b.bio}</p>}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* ---- 2. SERVICE ---- */}
          {step === 1 && (
            <section>
              <h1 className="font-display text-3xl sm:text-4xl">What are you having?</h1>
              {!services ? <Spinner /> : services.length === 0 ? (
                <div className="mt-6">
                  <Empty
                    title={`${barber?.name ?? 'That barber'} has no services set up yet.`}
                    action={<button onClick={() => setStep(0)} className="btn-ghost">Pick another barber</button>}
                  />
                </div>
              ) : (
                <div className="mt-6 space-y-2">
                  {services.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => { setServiceId(s.id); setSlot(null); setStep(2); }}
                      className={`card-interactive flex w-full items-center justify-between gap-4 p-4 text-left ${
                        serviceId === s.id ? 'border-brass ring-2 ring-brass/25' : ''
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block font-medium">{s.name}</span>
                        {s.description && (
                          <span className="mt-0.5 block text-sm text-steel">{s.description}</span>
                        )}
                        <span className="mt-1 block font-mono text-xs text-steel-light">
                          {duration(s.duration_minutes)}
                        </span>
                      </span>
                      <span className="shrink-0 font-display text-xl text-brass-dark">
                        {money(s.price_pence)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* ---- 3. DAY ---- */}
          {step === 2 && (
            <section>
              <h1 className="font-display text-3xl sm:text-4xl">Which day?</h1>
              <p className="mt-2 text-sm text-steel">
                Next three weeks. Times are {shop.shop_name}'s local times.
              </p>
              <div className="mt-6 grid grid-cols-4 gap-2 sm:grid-cols-7">
                {days.map((d) => {
                  const iso = d.format('YYYY-MM-DD');
                  const active = date === iso;
                  return (
                    <button
                      key={iso}
                      onClick={() => { setDate(iso); setSlot(null); setStep(3); }}
                      className={`tile flex-col py-3 ${active ? 'tile-active' : ''}`}
                    >
                      <span className={`label ${active ? 'text-ink/70' : ''}`}>{DAY_SHORT[d.day()]}</span>
                      <span className="mt-0.5 font-display text-xl">{d.date()}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* ---- 4. TIME ---- */}
          {step === 3 && (
            <section>
              <h1 className="font-display text-3xl sm:text-4xl">
                {date ? dayjs(date).format('dddd D MMMM') : 'Pick a time'}
              </h1>
              {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}
              {!slots ? <Spinner label="Checking the diary" /> : slots.length === 0 ? (
                <div className="mt-6">
                  <Empty
                    title={`${barber?.name ?? 'That barber'} has nothing free that day.`}
                    action={
                      <button onClick={() => setStep(2)} className="btn-ghost">
                        Pick another day
                      </button>
                    }
                  />
                </div>
              ) : (
                <div className="mt-6 grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {slots.map((s) => (
                    <button
                      key={s.startsAt}
                      onClick={() => { setSlot(s); setStep(4); }}
                      className={`tile py-3 font-mono text-sm ${slot?.startsAt === s.startsAt ? 'tile-active' : ''}`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* ---- 5. DETAILS ---- */}
          {step === 4 && slot && service && (
            <section>
              <h1 className="font-display text-3xl sm:text-4xl">Last bit</h1>

              {/* Order summary. Brass left rule ties it to the price,
                  which is the number people re-read before confirming. */}
              <div className="card mt-6 border-l-4 border-l-brass p-4">
                <p className="font-medium">
                  {service.name} with {barber?.name}
                </p>
                <p className="mt-1.5 font-mono text-sm text-steel">
                  {fmt(slot.startsAt, 'ddd D MMM · HH:mm', tz)} · {duration(service.duration_minutes)}
                </p>
                <p className="mt-2 font-display text-2xl text-brass-dark">
                  {money(service.price_pence)}
                </p>
              </div>

              {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}

              <div className="mt-6 space-y-4">
                <Field label="Your name" error={nameError}>
                  <input
                    className="field" value={form.name} autoComplete="name"
                    onBlur={() => setTouched((t) => ({ ...t, name: true }))}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </Field>
                <Field label="Email" hint="Your confirmation goes here." error={emailError}>
                  <input
                    className="field" type="email" value={form.email}
                    autoComplete="email" inputMode="email"
                    onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </Field>
                <Field label="Phone" hint="Optional — so the shop can reach you if plans change.">
                  <input
                    className="field" type="tel" value={form.phone}
                    autoComplete="tel" inputMode="tel"
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </Field>
                <Field label="Anything the barber should know" hint="Optional.">
                  <textarea
                    className="field" rows={2} value={form.notes} maxLength={1000}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  />
                </Field>
              </div>

              <button
                onClick={submit}
                disabled={!canSubmit}
                className="btn-primary mt-6 w-full"
              >
                {submitting ? 'Booking…' : 'Confirm booking'}
              </button>
              <p className="mt-3 text-center text-[13px] text-steel">
                No payment now. You can cancel from the confirmation email.
              </p>
            </section>
          )}
        </div>

        {/* ---------------- BACK / CANCEL ----------------
            Every step except the first gets a prominent Back button.
            Cancel is a quiet link, not a button — it is the one action
            on this screen we are not encouraging. */}
        <div className="mt-10 flex items-center justify-between gap-4 border-t border-steel/15 pt-6">
          {step > 0 ? (
            <button onClick={() => setStep(step - 1)} className="btn-ghost">
              ← Back
            </button>
          ) : (
            <span />
          )}
          <Link to={`/shop/${slug}`} className="text-sm text-steel underline underline-offset-4 hover:text-ink">
            Cancel
          </Link>
        </div>
      </div>
    </div>
  );
}

function Avatar({ name, photo }: { name: string; photo: string | null }) {
  // assetUrl turns "/uploads/staff/x.jpg" into an absolute URL the
  // browser on :5173 can actually fetch from the API on :4000.
  const src = assetUrl(photo);
  return src ? (
    <img src={src} alt="" className="avatar h-16 w-16" />
  ) : (
    <div className="avatar flex h-16 w-16 items-center justify-center bg-brass/15 font-display text-2xl text-brass-dark">
      {name.charAt(0)}
    </div>
  );
}
