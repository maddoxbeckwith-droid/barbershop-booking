import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { api, assetUrl, ApiError } from '../lib/api';
import type { DirectoryShop } from '../lib/api';
import { looksLikeEmail } from '../lib/format';
import { Spinner, ErrorNote, Empty, Field } from '../components/ui';

/**
 * THE LANDING PAGE — two audiences, one scroll.
 *
 * A customer looking for a haircut and a barbershop owner looking for
 * software want completely different things. Trying to serve both in
 * one hero produces a page that converts neither.
 *
 * So the page is sequenced: everything above the leads section is for
 * customers (hero → directory), and the leads section flips to a dark
 * ink background — a hard visual break that says "this part isn't for
 * you" to a customer and "this part is for you" to an owner. The nav's
 * "For barbers" link jumps straight there.
 *
 * Directory auto-populates: GET /api/shops returns every shop with
 * is_listed, which defaults TRUE at registration. No approval step.
 *
 * NEEDS TESTING: register a shop, reload /, confirm it appears.
 */

const PAGE_SIZE = 9;

export default function LandingPage() {
  useEffect(() => {
    document.title = 'Find your barber — book online in seconds';
  }, []);

  return (
    <div className="min-h-screen bg-white">
      <Nav />
      <Hero />
      <Directory />
      <Leads />
      <Footer />
    </div>
  );
}

/* ============================== NAV ============================== */

function Nav() {
  // Transparent over the hero, solid once you scroll past it. A nav bar
  // that is always solid steals 64px from the hero on a phone; one that
  // is always transparent becomes unreadable over the directory.
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const links = [
    { href: '#directory', label: 'Find a barber' },
    { href: '#for-barbers', label: 'For barbers' },
  ];

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 ${
        scrolled ? 'bg-ink/95 shadow-card backdrop-blur' : 'bg-transparent'
      }`}
    >
      <div className="container-page flex items-center justify-between gap-4 px-6 py-4">
        <a href="#top" className="font-display text-xl text-chalk">
          FLOBOOKIT<span className="text-brass">.</span>
        </a>

        <nav className="hidden items-center gap-8 sm:flex">
          {links.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="text-[15px] text-chalk/70 transition-colors hover:text-chalk"
            >
              {l.label}
            </a>
          ))}
          <Link to="/owner/login" className="btn-primary min-h-[40px] px-5 py-2 text-sm">
            Log in
          </Link>
        </nav>

        <button
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          className="flex h-11 w-11 flex-col items-center justify-center gap-1.5 rounded-lg text-chalk transition-colors hover:bg-chalk/10 sm:hidden"
        >
          <span className={`block h-0.5 w-5 bg-current transition-transform ${open ? 'translate-y-2 rotate-45' : ''}`} />
          <span className={`block h-0.5 w-5 bg-current transition-opacity ${open ? 'opacity-0' : ''}`} />
          <span className={`block h-0.5 w-5 bg-current transition-transform ${open ? '-translate-y-2 -rotate-45' : ''}`} />
        </button>
      </div>

      {open && (
        <div className="animate-fade-in border-t border-chalk/10 bg-ink px-6 py-4 sm:hidden">
          <nav className="flex flex-col gap-1">
            {links.map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className="flex min-h-[44px] items-center rounded-lg px-3 text-chalk/80 transition-colors hover:bg-chalk/10 hover:text-chalk"
              >
                {l.label}
              </a>
            ))}
            <Link to="/owner/login" className="btn-primary mt-3 w-full">Log in</Link>
          </nav>
        </div>
      )}
    </header>
  );
}

/* ============================== HERO ============================== */

function Hero() {
  return (
    <section id="top" className="relative isolate overflow-hidden">
      <div className="absolute inset-0 -z-20 bg-gradient-to-br from-ink-600 via-ink to-ink-900" />

      {/* Two soft brass glows. A flat gradient reads as a coloured
          rectangle; these give it depth without needing a photo that
          would date the page and cost 400KB. */}
      <div aria-hidden="true" className="pointer-events-none absolute -right-32 -top-32 -z-10 h-[28rem] w-[28rem] rounded-full bg-brass/10 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -left-24 -z-10 h-96 w-96 rounded-full bg-moss/20 blur-3xl" />

      {/* Barber-pole hairline along the very bottom — the one place the
          brand shows up on an otherwise restrained hero. */}
      <div aria-hidden="true" className="pole absolute inset-x-0 bottom-0 z-10 h-1" />

      <div className="container-page px-6 pb-24 pt-36 text-center sm:pb-32 sm:pt-44">
        <p className="eyebrow animate-fade-in">Barbershops near you</p>

        <h1 className="mx-auto mt-4 max-w-3xl animate-fade-up text-chalk">
          Find your <span className="text-brass">perfect barber</span>
        </h1>

        <p className="mx-auto mt-6 max-w-xl animate-fade-up text-[17px] leading-relaxed text-chalk/70 sm:text-lg">
          Book online in seconds. No phone calls, no waiting, no account to make.
        </p>

        <div className="mt-10 flex animate-fade-up flex-col items-center justify-center gap-3 sm:flex-row">
          <a href="#directory" className="btn-primary w-full sm:w-auto sm:px-10">
            Browse barbers
          </a>
          <a
            href="#for-barbers"
            className="btn-ghost w-full border-chalk/25 bg-transparent text-chalk hover:border-chalk hover:bg-chalk/10 sm:w-auto"
          >
            I run a barbershop
          </a>
        </div>

        <ul className="mx-auto mt-14 grid max-w-2xl grid-cols-1 gap-4 text-sm text-chalk/50 sm:grid-cols-3">
          {['Free to book', 'Instant confirmation', 'Cancel any time'].map((t) => (
            <li key={t} className="flex items-center justify-center gap-2">
              <span className="text-brass" aria-hidden="true">✓</span> {t}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ============================ DIRECTORY ============================ */

function Directory() {
  const [shops, setShops] = useState<DirectoryShop[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(PAGE_SIZE);

  const load = useCallback(() => {
    setError(null);
    api<{ shops: DirectoryShop[] }>('/api/shops')
      .then((d) => setShops(d.shops))
      .catch((e: Error) => { setShops([]); setError(e.message); });
  }, []);

  useEffect(load, [load]);

  // Client-side filter. The whole directory is one small JSON payload,
  // so searching in memory is instant and costs no round trip — the
  // right call until there are hundreds of shops.
  const filtered = useMemo(() => {
    if (!shops) return [];
    const term = q.trim().toLowerCase();
    if (!term) return shops;
    return shops.filter((s) =>
      [s.name, s.city, s.address, s.postcode]
        .filter(Boolean)
        .some((f) => String(f).toLowerCase().includes(term))
    );
  }, [shops, q]);

  useEffect(() => { setShown(PAGE_SIZE); }, [q]);

  return (
    <section id="directory" className="section scroll-mt-20 bg-chalk">
      <div className="container-page">
        <div className="text-center">
          <p className="eyebrow">Directory</p>
          <h2 className="mt-2">Barbershops taking bookings</h2>
          <p className="lede mx-auto mt-3 max-w-xl">
            Every shop here books online. Pick one, choose your barber, done.
          </p>
        </div>

        {/* ---- search ---- */}
        <div className="mx-auto mt-10 max-w-xl">
          <label htmlFor="shop-search" className="sr-only">Search barbershops</label>
          <div className="relative">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-steel-light"
            >
              ⌕
            </span>
            <input
              id="shop-search"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by shop name or town…"
              className="field h-14 rounded-xl pl-11 pr-4 text-[16px] shadow-card"
            />
          </div>
          {shops && (
            <p className="mt-3 text-center text-sm text-steel">
              {q
                ? `${filtered.length} of ${shops.length} shop${shops.length === 1 ? '' : 's'}`
                : `${shops.length} shop${shops.length === 1 ? '' : 's'} listed`}
            </p>
          )}
        </div>

        {error && <div className="mx-auto mt-8 max-w-xl"><ErrorNote onRetry={load}>{error}</ErrorNote></div>}

        {/* ---- grid ---- */}
        <div className="mt-10">
          {!shops ? (
            <Spinner label="Loading barbershops" />
          ) : filtered.length === 0 ? (
            <div className="mx-auto max-w-xl">
              <Empty
                title={
                  q
                    ? `Nothing matching "${q}". Try a town, or part of the shop's name.`
                    : 'No shops listed yet. Check back soon.'
                }
                action={q ? <button onClick={() => setQ('')} className="btn-ghost">Clear search</button> : undefined}
              />
            </div>
          ) : (
            <>
              {/* 1 / 2 / 3 columns */}
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {filtered.slice(0, shown).map((s) => <ShopCard key={s.slug} shop={s} />)}
              </div>

              {filtered.length > shown && (
                <div className="mt-10 text-center">
                  <button onClick={() => setShown((n) => n + PAGE_SIZE)} className="btn-ghost">
                    Show {Math.min(PAGE_SIZE, filtered.length - shown)} more
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function ShopCard({ shop }: { shop: DirectoryShop }) {
  const logo = assetUrl(shop.logo_url);
  const hero = assetUrl(shop.hero_image_url);
  const where = [shop.city, shop.postcode].filter(Boolean).join(' · ');

  return (
    <Link
      to={`/shop/${shop.slug}`}
      className="card-interactive group flex flex-col overflow-hidden"
    >
      {/* Cover: the shop's header photo if they have one, otherwise the
          ink gradient with their initial. Every card is the same height
          either way, so a shop that hasn't uploaded anything doesn't
          leave a hole in the grid. */}
      <div className="relative h-32 shrink-0 overflow-hidden bg-gradient-to-br from-ink-600 to-ink-900">
        {hero && (
          <img
            src={hero}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover opacity-60 transition-transform duration-500 group-hover:scale-105"
          />
        )}
        {!hero && (
          <span className="absolute inset-0 flex items-center justify-center font-display text-5xl text-chalk/15">
            {shop.name.charAt(0)}
          </span>
        )}

        {logo && (
          <img
            src={logo}
            alt=""
            loading="lazy"
            className="absolute bottom-3 left-4 h-10 w-auto max-w-[60%] object-contain drop-shadow"
          />
        )}

        <span className="badge-brass absolute right-3 top-3 bg-ink/70 text-brass backdrop-blur">
          {shop.barber_count > 0
            ? `${shop.barber_count} barber${shop.barber_count === 1 ? '' : 's'}`
            : 'Setting up'}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-5">
        <h3 className="transition-colors group-hover:text-brass-dark">{shop.name}</h3>

        {(shop.address || where) && (
          <p className="mt-1.5 text-[15px] leading-relaxed text-steel">
            {shop.address && <span className="block">{shop.address}</span>}
            {where && <span className="block text-steel-light">{where}</span>}
          </p>
        )}

        {shop.about_text && (
          <p className="clamp-2 mt-3 text-sm leading-relaxed text-steel-light">{shop.about_text}</p>
        )}

        <span className="mt-5 inline-flex items-center gap-1.5 pt-1 text-sm font-medium text-brass-dark transition-all group-hover:gap-2.5 group-hover:text-brass">
          View shop <span aria-hidden="true">→</span>
        </span>
      </div>
    </Link>
  );
}

/* ============================== LEADS ============================== */

const BLANK = { shopName: '', ownerName: '', email: '', phone: '', city: '', message: '', website: '' };

function Leads() {
  const [form, setForm] = useState(BLANK);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const successRef = useRef<HTMLDivElement>(null);

  const set = (k: keyof typeof BLANK) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const blur = (k: string) => () => setTouched((t) => ({ ...t, [k]: true }));

  const errors = {
    shopName: touched.shopName && !form.shopName.trim() ? "What's the shop called?" : null,
    ownerName: touched.ownerName && !form.ownerName.trim() ? "What's your name?" : null,
    email: touched.email && !looksLikeEmail(form.email) ? 'Check the email format' : null,
  };
  const valid =
    form.shopName.trim() !== '' && form.ownerName.trim() !== '' && looksLikeEmail(form.email);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ shopName: true, ownerName: true, email: true });
    if (!valid || busy) return;

    setBusy(true);
    setError(null);
    try {
      await api('/api/leads', {
        method: 'POST',
        body: {
          shopName: form.shopName.trim(),
          ownerName: form.ownerName.trim(),
          email: form.email.trim(),
          phone: form.phone.trim() || undefined,
          city: form.city.trim() || undefined,
          message: form.message.trim() || undefined,
          website: form.website || undefined,   // honeypot
        },
      });
      setForm(BLANK);
      setTouched({});
      setDone(true);
      // Move focus so a screen reader announces the confirmation and a
      // phone doesn't leave you staring at an empty form wondering.
      requestAnimationFrame(() => successRef.current?.focus());
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    // Hard visual break: everything above is for customers, this is for
    // shop owners. Same page, different audience, different background.
    <section id="for-barbers" className="section relative isolate scroll-mt-20 overflow-hidden">
      <div className="absolute inset-0 -z-20 bg-gradient-to-br from-ink-600 via-ink to-ink-900" />
      <div aria-hidden="true" className="pointer-events-none absolute -left-32 top-0 -z-10 h-96 w-96 rounded-full bg-brass/10 blur-3xl" />

      <div className="container-page">
        <div className="grid items-start gap-12 lg:grid-cols-2 lg:gap-16">
          {/* ---- value prop ---- */}
          <div className="text-chalk">
            <p className="eyebrow">For barbershops</p>
            <h2 className="mt-2 text-chalk">
              Grow your barbershop <span className="text-brass">online</span>
            </h2>

            <div className="mt-6 space-y-4 text-[17px] leading-relaxed text-chalk/70">
              <p>
                Your customers want to book at 11pm, not ring you at 11am while
                you're mid-fade. Give them a page that takes bookings while the
                shop is shut.
              </p>
              <p>
                You get a website, an online diary your barbers can check from
                their phones, and confirmation emails that go out automatically.
                Double-bookings are impossible — the system won't allow them.
              </p>
              <p>
                Set-up takes an afternoon. Tell us about your shop and we'll get
                you live.
              </p>
            </div>

            <ul className="mt-8 space-y-3">
              {[
                'Your own booking website',
                'Diary for every barber',
                'Automatic confirmations',
                'No double-bookings, ever',
              ].map((t) => (
                <li key={t} className="flex items-center gap-3 text-chalk/80">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brass/20 text-sm text-brass" aria-hidden="true">
                    ✓
                  </span>
                  {t}
                </li>
              ))}
            </ul>
          </div>

          {/* ---- form ---- */}
          <div className="rounded-2xl bg-chalk p-6 shadow-lift sm:p-8">
            {done ? (
              <div
                ref={successRef}
                tabIndex={-1}
                role="status"
                className="animate-fade-up py-8 text-center outline-none"
              >
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success/10 text-2xl text-success" aria-hidden="true">
                  ✓
                </span>
                <h3 className="mt-5">Thanks — we'll be in touch soon</h3>
                <p className="mt-2 text-steel">
                  We read every one of these. Expect a reply within a day or two.
                </p>
                <button onClick={() => setDone(false)} className="btn-ghost mt-6">
                  Send another
                </button>
              </div>
            ) : (
              <form onSubmit={submit} noValidate>
                <h3>Get started</h3>
                <p className="form-hint mb-5">No obligation, no card needed.</p>

                {error && <div className="mb-4"><ErrorNote>{error}</ErrorNote></div>}

                <div className="space-y-4">
                  <Field label="Shop name" error={errors.shopName}>
                    <input
                      className={`field ${errors.shopName ? 'field-error' : ''}`}
                      value={form.shopName} onChange={set('shopName')} onBlur={blur('shopName')}
                      autoComplete="organization" placeholder="Fades Barbers"
                    />
                  </Field>

                  <Field label="Your name" error={errors.ownerName}>
                    <input
                      className={`field ${errors.ownerName ? 'field-error' : ''}`}
                      value={form.ownerName} onChange={set('ownerName')} onBlur={blur('ownerName')}
                      autoComplete="name"
                    />
                  </Field>

                  <Field label="Email" error={errors.email}>
                    <input
                      className={`field ${errors.email ? 'field-error' : ''}`}
                      type="email" inputMode="email" autoComplete="email"
                      value={form.email} onChange={set('email')} onBlur={blur('email')}
                    />
                  </Field>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Phone" hint="Optional">
                      <input
                        className="field" type="tel" inputMode="tel" autoComplete="tel"
                        value={form.phone} onChange={set('phone')}
                      />
                    </Field>
                    <Field label="Town or city" hint="Optional">
                      <input
                        className="field" autoComplete="address-level2"
                        value={form.city} onChange={set('city')} placeholder="Leatherhead"
                      />
                    </Field>
                  </div>

                  <Field label="Anything else" hint="Optional — how many barbers, what you use now.">
                    <textarea
                      className="field" rows={3} maxLength={2000}
                      value={form.message} onChange={set('message')}
                    />
                  </Field>
                </div>

                {/* HONEYPOT — off-screen, not display:none. Some bots skip
                    hidden inputs but fill everything else; this catches
                    those. tabIndex/autoComplete/aria-hidden keep it away
                    from humans and assistive tech. */}
                <div className="absolute left-[-9999px] top-0" aria-hidden="true">
                  <label htmlFor="website">Website (leave blank)</label>
                  <input
                    id="website" name="website" tabIndex={-1} autoComplete="off"
                    value={form.website} onChange={set('website')}
                  />
                </div>

                <button type="submit" disabled={busy} className="btn-primary mt-6 w-full">
                  {busy ? 'Sending…' : 'Get started'}
                </button>
                <p className="form-hint mt-3 text-center">
                  We'll only use this to contact you about your shop.
                </p>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ============================== FOOTER ============================== */

function Footer() {
  return (
    <footer className="bg-ink-900 px-6 py-14 text-chalk">
      <div className="container-page">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="font-display text-xl">
              FLOBOOKIT<span className="text-brass">.</span>
            </p>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-chalk/50">
              Online booking for independent barbershops. Built for one chair or six.
            </p>
          </div>

          <div>
            <p className="label text-brass">Customers</p>
            <ul className="mt-3 space-y-2 text-sm text-chalk/60">
              <li><a href="#directory" className="hover:text-chalk">Find a barber</a></li>
              <li><a href="#top" className="hover:text-chalk">How it works</a></li>
            </ul>
          </div>

          <div>
            <p className="label text-brass">Barbershops</p>
            <ul className="mt-3 space-y-2 text-sm text-chalk/60">
              <li><a href="#for-barbers" className="hover:text-chalk">Join the platform</a></li>
              <li><Link to="/owner/login" className="hover:text-chalk">Shop login</Link></li>
              <li><Link to="/staff/login" className="hover:text-chalk">Barber login</Link></li>
            </ul>
          </div>

          <div>
            <p className="label text-brass">Contact</p>
            <ul className="mt-3 space-y-2 text-sm text-chalk/60">
              <li>
                <a href="mailto:Hnm44bs@gmail.com" className="break-all hover:text-chalk">
                  Hnm44bs@gmail.com
                </a>
              </li>
              <li><a href="#for-barbers" className="hover:text-chalk">Enquiries</a></li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-chalk/10 pt-6 text-[13px] text-chalk/40 sm:flex-row">
          <p>© {new Date().getFullYear()} Chair. All rights reserved.</p>
          <p>Made for barbers who'd rather be cutting hair.</p>
        </div>
      </div>
    </footer>
  );
}
