import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import Footer from '../components/Footer';

const SUPPORT_EMAIL = 'support@flobookit.com';

/** Answers written to actually solve the problem, not to look thorough. */
const FAQS: { q: string; a: React.ReactNode }[] = [
  {
    q: 'How do I add a barber?',
    a: (
      <>
        <p><strong>Barbers → Add a barber.</strong> Name is the only required field.</p>
        <p>
          Then set their working hours in the same panel — a barber with no hours
          is <strong>not bookable</strong> and will not appear in the booking flow.
          That is the single most common reason a new shop takes no bookings.
        </p>
        <p>
          Save first, then reopen them to upload a photo (the upload needs the
          barber to exist).
        </p>
      </>
    ),
  },
  {
    q: 'How do I set opening hours?',
    a: (
      <>
        <p><strong>Opening hours</strong> in the sidebar. Tick "Closed" for days you're shut.</p>
        <p>
          These are the outer boundary. A customer can only book when the shop is
          open <em>and</em> that barber is rostered on. If a barber's rota says
          8am but the shop opens at 9, bookings start at 9.
        </p>
      </>
    ),
  },
  {
    q: 'How do I view analytics?',
    a: (
      <p>
        <strong>Analytics</strong> in the sidebar. Revenue, bookings, performance
        by barber and by service, your busiest day and hour, and a 12-month trend.
        Revenue counts confirmed and completed bookings only — never cancellations
        or no-shows.
      </p>
    ),
  },
  {
    q: 'How do I reset my password?',
    a: (
      <p>
        On the login screen, use{' '}
        <Link to="/request-password-reset" className="link">Forgot password</Link>.
        The link we email works once and expires after an hour. If it's not there
        within a few minutes, check spam.
      </p>
    ),
  },
  {
    q: 'Can customers reschedule bookings?',
    a: (
      <>
        <p>
          Not directly. Every confirmation email has a cancel link — a customer
          cancels and rebooks, which puts the slot straight back on sale.
        </p>
        <p>
          You can also change any booking's status from <strong>Diary</strong>.
          If moving a booking properly is something you need often, tell us —
          it's high on the list.
        </p>
      </>
    ),
  },
  {
    q: 'How do I add reviews to my page?',
    a: (
      <p>
        <strong>Shop details → Reviews.</strong> Add what customers have told
        you, or copy them from Google. They appear in the carousel on your public
        page immediately. You can hide one without deleting it.
      </p>
    ),
  },
  {
    q: 'How do I cancel my subscription?',
    a: (
      <>
        <p>
          Email <a href={`mailto:${SUPPORT_EMAIL}`} className="link">{SUPPORT_EMAIL}</a>{' '}
          from the address on the account. After the 6-month minimum term it's
          one month's notice.
        </p>
        <p>
          <strong>Ask us for a data export before you cancel.</strong> See below.
        </p>
      </>
    ),
  },
  {
    q: 'What happens to my data if I leave?',
    a: (
      <>
        <p>
          We keep it for <strong>30 days</strong> after your subscription ends so
          you can request an export, then it is permanently deleted. It cannot be
          recovered afterwards.
        </p>
        <p>
          Email us for an export at any time — we aim to turn it round in 7 days.
          Full detail in the{' '}
          <Link to="/terms-and-conditions" className="link">Terms</Link> and{' '}
          <Link to="/privacy-policy" className="link">Privacy Policy</Link>.
        </p>
      </>
    ),
  },
  {
    q: 'A customer says they never got their confirmation',
    a: (
      <>
        <p>
          Check <strong>Shop details → Email</strong> is filled in — that address
          also receives your copy of every new booking.
        </p>
        <p>
          Then ask them to check spam. If it's still missing, email us the booking
          time and customer email and we'll check the delivery log.
        </p>
      </>
    ),
  },
];

export default function Support() {
  const [open, setOpen] = useState<number | null>(0);

  useEffect(() => {
    document.title = 'Support — FLOBOOKIT';
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-steel/15 bg-ink px-6 py-4">
        <div className="container-page flex items-center justify-between gap-4">
          <Link to="/" className="font-display text-xl text-cream">
            FLO<span className="text-brass">BOOKIT</span>
          </Link>
          <Link to="/owner/login" className="text-sm text-cream/70 hover:text-cream">Log in</Link>
        </div>
      </header>

      <main className="px-6 py-12 sm:py-16">
        <div className="mx-auto w-full max-w-2xl">
          <p className="eyebrow">Support</p>
          <h1 className="mt-2">Get help</h1>
          <p className="lede mt-4">
            A real person reads every email. Most things below you can fix in a
            minute without us.
          </p>

          {/* ---- contact ---- */}
          <div className="card mt-10 p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="label">Email us</p>
                <a href={`mailto:${SUPPORT_EMAIL}`} className="mt-1 block font-display text-2xl text-ink hover:text-brass-dark">
                  {SUPPORT_EMAIL}
                </a>
              </div>
              <a href={`mailto:${SUPPORT_EMAIL}`} className="btn-primary">Send an email</a>
            </div>

            <dl className="mt-6 grid gap-4 border-t border-steel/15 pt-5 sm:grid-cols-3">
              <div>
                <dt className="label">Response time</dt>
                <dd className="mt-1 text-[15px]">Within 24 hours</dd>
              </div>
              <div>
                <dt className="label">Hours</dt>
                <dd className="mt-1 text-[15px]">Mon–Fri, UK time</dd>
              </div>
              <div>
                <dt className="label">Urgent</dt>
                <dd className="mt-1 text-[15px]">Within 12 hours</dd>
              </div>
            </dl>
          </div>

          {/* ---- escalation ---- */}
          <div className="mt-4 rounded-lg border-l-4 border-oxblood bg-oxblood-light p-5">
            <p className="font-medium text-ink">Something broken and costing you bookings?</p>
            <p className="mt-1.5 text-[15px] leading-relaxed text-steel">
              Put <strong className="font-mono text-ink">URGENT</strong> at the start
              of the subject line and we'll prioritise it within 12 hours. Use it for
              things like your booking page being down or double-bookings appearing —
              not for questions.
            </p>
            <p className="mt-3 text-[15px]">
              <a href={`mailto:${SUPPORT_EMAIL}?subject=URGENT%3A%20`} className="link font-medium">
                Email with URGENT in the subject →
              </a>
            </p>
          </div>

          {/* ---- what to include ---- */}
          <div className="mt-4 rounded-lg bg-cream p-5">
            <p className="font-medium">To get answered faster, include:</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px] leading-relaxed text-steel">
              <li>your shop's booking link (the /shop/… address)</li>
              <li>what you expected to happen, and what happened instead</li>
              <li>a screenshot if it's something on screen</li>
              <li>the date and time if it's about a specific booking</li>
            </ul>
          </div>

          {/* ---- FAQ ---- */}
          <h2 className="mt-14">Common questions</h2>
          <div className="mt-6 space-y-3">
            {FAQS.map((f, i) => (
              <div key={f.q} className="card overflow-hidden">
                <button
                  onClick={() => setOpen(open === i ? null : i)}
                  aria-expanded={open === i}
                  className="flex min-h-[56px] w-full items-center justify-between gap-4 px-5 py-4 text-left font-medium transition-colors hover:bg-cream-light"
                >
                  {f.q}
                  <span
                    aria-hidden="true"
                    className={`shrink-0 text-brass transition-transform duration-200 ${open === i ? 'rotate-45' : ''}`}
                  >
                    +
                  </span>
                </button>
                {open === i && (
                  <div className="animate-fade-in space-y-3 border-t border-steel/10 px-5 py-4 leading-relaxed text-steel">
                    {f.a}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="mt-12 rounded-lg border border-dashed border-steel/30 p-6 text-center">
            <p className="text-steel">Not answered here?</p>
            <a href={`mailto:${SUPPORT_EMAIL}`} className="btn-ghost mt-3">
              Email {SUPPORT_EMAIL}
            </a>
          </div>

          <div className="mt-12 flex flex-wrap gap-3 border-t border-steel/15 pt-8">
            <Link to="/terms-and-conditions" className="btn-ghost py-2 text-sm">Terms</Link>
            <Link to="/privacy-policy" className="btn-ghost py-2 text-sm">Privacy</Link>
          </div>
        </div>
      </main>

      <Footer compact />
    </div>
  );
}
