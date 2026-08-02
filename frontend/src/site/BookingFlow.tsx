import React, { useEffect, useState } from 'react';
import { useParams, useSearchParams, Link, useNavigate } from 'react-router-dom';
import { api, ApiError, Shop, Staff, Service, Slot, Booking } from '../lib/api';
import { money, duration, dayjs, DAY_SHORT } from '../lib/format';
import { Spinner, ErrorNote, Empty, Field } from '../components/ui';

type ShopPayload = { shop: Shop; staff: Staff[]; services: Service[] };

const STEPS = ['Barber', 'Service', 'Day', 'Time', 'Details'] as const;

export default function BookingFlow() {
  const { slug } = useParams<{ slug: string }>();
  const [params] = useSearchParams();
  const navigate = useNavigate();

  const [data, setData] = useState<ShopPayload | null>(null);
  const [step, setStep] = useState(0);

  const [staffId, setStaffId] = useState<string | null>(params.get('staff'));
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);

  const [services, setServices] = useState<Service[] | null>(null);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({ name: '', email: '', phone: '', notes: '' });

  // Load shop once.
  useEffect(() => {
    api<ShopPayload>(`/api/shop/${slug}`)
      .then((d) => { setData(d); if (params.get('staff')) setStep(1); })
      .catch((e) => setError(e.message));
  }, [slug]);

  // Services this barber offers.
  useEffect(() => {
    if (!staffId) return;
    setServices(null);
    api<{ services: Service[] }>(`/api/shop/${slug}/staff/${staffId}/services`)
      .then((d) => setServices(d.services))
      .catch((e) => setError(e.message));
  }, [staffId, slug]);

  // Times for the chosen day.
  useEffect(() => {
    if (!staffId || !serviceId || !date) return;
    setSlots(null);
    api<{ slots: Slot[] }>(`/api/shop/${slug}/slots?staffId=${staffId}&serviceId=${serviceId}&date=${date}`)
      .then((d) => setSlots(d.slots))
      .catch((e) => setError(e.message));
  }, [staffId, serviceId, date, slug]);

  if (error && !data) return <div className="mx-auto max-w-lg p-8"><ErrorNote>{error}</ErrorNote></div>;
  if (!data) return <div className="mx-auto max-w-lg p-8"><Spinner /></div>;

  const { shop } = data;
  const barber = data.staff.find((s) => s.id === staffId);
  const service = (services ?? data.services).find((s) => s.id === serviceId);
  const tz = shop.timezone;

  // Next 21 days — a barber's booking horizon, not a full year.
  const days = Array.from({ length: 21 }, (_, i) => dayjs().tz(tz).add(i, 'day'));

  const submit = async () => {
    if (!slot) return;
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
      navigate(`/shop/${slug}/booking/${res.booking.cancellation_token}`);
    } catch (e) {
      const err = e as ApiError;
      setError(err.message);
      // Slot taken while they were typing — send them back to pick again.
      if (err.status === 409) { setSlot(null); setSlots(null); setStep(3); }
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-chalk">
      {/* SIGNATURE: the barber pole fills as you progress.
          Thin bar across the top on a phone, full-height rail on
          desktop. Driven by one CSS variable so there is no
          window-width branching in render. */}
      <div
        className="fixed inset-x-0 top-0 z-30 h-1.5 bg-steel/20 sm:inset-y-0 sm:right-auto sm:h-auto sm:w-3"
        style={{ '--fill': `${((step + 1) / STEPS.length) * 100}%` } as React.CSSProperties}
      >
        <div className="pole h-full w-[var(--fill)] transition-all duration-500 sm:h-[var(--fill)] sm:w-full" />
      </div>

      <div className="mx-auto max-w-2xl px-6 pb-24 pt-10 sm:pl-12">
        <Link to={`/shop/${slug}`} className="label hover:text-ink">
          ← {shop.shop_name}
        </Link>

        {/* Step trail — reflects real sequence, so numbering earns its place. */}
        <ol className="mt-6 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {STEPS.map((s, i) => (
            <li key={s} className={i === step ? 'font-medium text-ink' : 'text-steel'}>
              <button
                disabled={i > step}
                onClick={() => setStep(i)}
                className="disabled:cursor-default"
              >
                <span className="font-mono text-xs">{i + 1}</span> {s}
              </button>
            </li>
          ))}
        </ol>

        <div className="mt-8">
          {/* ---- 1. BARBER ---- */}
          {step === 0 && (
            <section>
              <h1 className="font-display text-4xl">Who's cutting?</h1>
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                {data.staff.map((b) => (
                  <button
                    key={b.id}
                    onClick={() => { setStaffId(b.id); setServiceId(null); setSlot(null); setStep(1); }}
                    className={`card flex items-center gap-4 p-3 text-left hover:border-enamel ${staffId === b.id ? 'border-enamel' : ''}`}
                  >
                    {b.photo_url ? (
                      <img src={b.photo_url} alt="" className="h-16 w-16 shrink-0 object-cover" />
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center bg-enamel/10 font-display text-2xl text-enamel/50">
                        {b.name.charAt(0)}
                      </div>
                    )}
                    <div>
                      <p className="font-medium">{b.name}</p>
                      {b.bio && <p className="line-clamp-2 text-sm text-steel">{b.bio}</p>}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* ---- 2. SERVICE ---- */}
          {step === 1 && (
            <section>
              <h1 className="font-display text-4xl">What are you having?</h1>
              {!services ? <Spinner /> : services.length === 0 ? (
                <Empty title={`${barber?.name} has no services set up yet.`} />
              ) : (
                <div className="mt-6">
                  {services.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => { setServiceId(s.id); setSlot(null); setStep(2); }}
                      className={`flex w-full items-center justify-between border-b border-steel/20 py-4 text-left hover:bg-white ${serviceId === s.id ? 'bg-white' : ''}`}
                    >
                      <span>
                        <span className="font-medium">{s.name}</span>
                        {s.description && (
                          <span className="mt-0.5 block text-sm text-steel">{s.description}</span>
                        )}
                        <span className="mt-0.5 block font-mono text-xs text-steel">
                          {duration(s.duration_minutes)}
                        </span>
                      </span>
                      <span className="font-display text-xl">{money(s.price_pence)}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* ---- 3. DAY ---- */}
          {step === 2 && (
            <section>
              <h1 className="font-display text-4xl">Which day?</h1>
              <div className="mt-6 grid grid-cols-4 gap-2 sm:grid-cols-7">
                {days.map((d) => {
                  const iso = d.format('YYYY-MM-DD');
                  const active = date === iso;
                  return (
                    <button
                      key={iso}
                      onClick={() => { setDate(iso); setSlot(null); setStep(3); }}
                      className={`border py-3 text-center ${active ? 'border-enamel bg-enamel text-chalk' : 'border-steel/30 bg-white hover:border-ink'}`}
                    >
                      <span className="label block">{DAY_SHORT[d.day()]}</span>
                      <span className="mt-1 block font-display text-xl">{d.date()}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* ---- 4. TIME ---- */}
          {step === 3 && (
            <section>
              <h1 className="font-display text-4xl">
                {dayjs(date).format('dddd D MMMM')}
              </h1>
              {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}
              {!slots ? <Spinner label="Checking the diary" /> : slots.length === 0 ? (
                <Empty
                  title={`${barber?.name} is fully booked that day.`}
                  action={
                    <button onClick={() => setStep(2)} className="btn-ghost">
                      Pick another day
                    </button>
                  }
                />
              ) : (
                <div className="mt-6 grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {slots.map((s) => (
                    <button
                      key={s.startsAt}
                      onClick={() => { setSlot(s); setStep(4); }}
                      className={`border py-3 font-mono text-sm ${slot?.startsAt === s.startsAt ? 'border-enamel bg-enamel text-chalk' : 'border-steel/30 bg-white hover:border-ink'}`}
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
              <h1 className="font-display text-4xl">Last bit</h1>

              <div className="mt-6 border-l-2 border-brass bg-white p-4">
                <p className="font-medium">
                  {service.name} with {barber?.name}
                </p>
                <p className="mt-1 font-mono text-sm text-steel">
                  {dayjs(slot.startsAt).tz(tz).format('ddd D MMM · HH:mm')} · {duration(service.duration_minutes)} · {money(service.price_pence)}
                </p>
              </div>

              {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}

              <div className="mt-6 space-y-4">
                <Field label="Your name">
                  <input
                    className="field" value={form.name} autoComplete="name"
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </Field>
                <Field label="Email" hint="Your confirmation goes here.">
                  <input
                    className="field" type="email" value={form.email} autoComplete="email"
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </Field>
                <Field label="Phone" hint="Optional — so the shop can reach you if plans change.">
                  <input
                    className="field" type="tel" value={form.phone} autoComplete="tel"
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </Field>
                <Field label="Anything the barber should know" hint="Optional.">
                  <textarea
                    className="field" rows={2} value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  />
                </Field>
              </div>

              <button
                onClick={submit}
                disabled={submitting || !form.name.trim() || !form.email.trim()}
                className="btn-primary mt-6 w-full"
              >
                {submitting ? 'Booking…' : 'Confirm booking'}
              </button>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
