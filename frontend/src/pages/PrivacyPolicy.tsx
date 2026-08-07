import LegalShell, { Clause } from '../components/LegalShell';

/**
 * TEMPLATE — NOT LEGAL ADVICE.
 *
 * The most important thing I've added that your brief didn't have is
 * section 4: the controller/processor split. Under UK GDPR the shop is
 * the controller for its customers' data and FLOBOOKIT is the processor.
 * Getting that wrong means you'd be answering subject access requests
 * you have no authority to answer — and Article 28 requires a written
 * processor agreement, which is a document you still need.
 *
 * Also corrected: the brief listed Resend as the email processor. You
 * moved to Gmail SMTP, so the processor is Google. Naming the wrong one
 * is exactly the kind of inaccuracy the ICO cares about.
 *
 * Everything in [SQUARE BRACKETS] must be filled in before launch.
 */
export default function PrivacyPolicy() {
  return (
    <LegalShell
      title="Privacy Policy"
      updated="4 August 2026"
      contents={[
        'Who is responsible',
        'What we collect',
        'Why we use it, and our lawful basis',
        'Controller and processor — who answers to whom',
        'Who else touches the data',
        'How long we keep it',
        'Security',
        'Cookies',
        'Your rights',
        'Changes to this policy',
      ]}
      intro={
        <p>
          This explains what personal data FLOBOOKIT collects, why, and what
          you can do about it. It covers both barbershops who hold an account
          and customers who book through a shop's page.
        </p>
      }
    >
      <Clause n={1} title="Who is responsible">
        <p>
          FLOBOOKIT is operated by <strong>[COMPANY LEGAL NAME]</strong>,
          registered in England and Wales
          (number <strong>[COMPANY NUMBER]</strong>), registered office{' '}
          <strong>[REGISTERED ADDRESS]</strong>. ICO registration number{' '}
          <strong>[ICO NUMBER]</strong>.
        </p>
        <p>
          Privacy questions:{' '}
          <a href="mailto:support@flobookit.com">support@flobookit.com</a>.
        </p>
      </Clause>

      <Clause n={2} title="What we collect">
        <p><strong>From barbershops (account holders):</strong></p>
        <ul>
          <li>email address and a hashed password</li>
          <li>shop name, address, town, postcode, phone, public email</li>
          <li>logo, header photo and gallery images you upload</li>
          <li>barber names, biographies and photos</li>
          <li>service names, durations and prices; opening hours</li>
          <li>any reviews you add yourself</li>
          <li>IP address and timestamps for security and abuse prevention</li>
        </ul>

        <p><strong>From customers (people booking an appointment):</strong></p>
        <ul>
          <li>name, email address and — if given — phone number</li>
          <li>the date, time, service and barber booked</li>
          <li>any note added to the booking</li>
        </ul>

        <p><strong>From barbershops enquiring about the platform:</strong></p>
        <ul>
          <li>shop name, your name, email, phone, town and your message</li>
        </ul>

        <p>
          <strong>We never see or store payment card details.</strong> Card
          data goes directly to Stripe and does not pass through our systems.
        </p>
      </Clause>

      <Clause n={3} title="Why we use it, and our lawful basis">
        <ul>
          <li>
            <strong>To run the booking platform</strong> — performance of our
            contract with the shop.
          </li>
          <li>
            <strong>To send booking confirmations and cancellation links</strong> —
            performance of the contract between the customer and the shop.
          </li>
          <li>
            <strong>To produce analytics for the shop owner</strong> — our and
            the shop's legitimate interest in understanding their business.
          </li>
          <li>
            <strong>To keep the service secure</strong> (rate limiting, abuse
            logs) — legitimate interest.
          </li>
          <li>
            <strong>To reply to enquiries from the landing page</strong> —
            legitimate interest in responding to someone who contacted us.
          </li>
        </ul>
        <p>
          We do not sell personal data, and we do not use it for advertising or
          profiling.
        </p>
      </Clause>

      <Clause n={4} title="Controller and processor — who answers to whom">
        <p>
          This section matters and is easy to get wrong, so it is spelled out.
        </p>
        <ul>
          <li>
            <strong>For customer booking data, the barbershop is the
            controller</strong> and FLOBOOKIT is the processor. The shop
            decides what to collect and why; we only process it on their
            documented instructions. A customer wanting their data accessed,
            corrected or deleted should ask the shop, and the shop must
            respond within one month.
          </li>
          <li>
            <strong>For barbershop account data, FLOBOOKIT is the
            controller.</strong> Shop owners exercise their rights directly
            with us.
          </li>
        </ul>
        <p>
          Where we act as processor, our processing terms form part of the{' '}
          <a href="/terms-and-conditions">Terms &amp; Conditions</a> and satisfy
          Article 28 UK GDPR. We will assist shops in responding to data subject
          requests and will not engage a new sub-processor without notice.
        </p>
      </Clause>

      <Clause n={5} title="Who else touches the data">
        <p>Our sub-processors:</p>
        <ul>
          <li>
            <strong>Railway</strong> — hosting and database. Data stored in{' '}
            <strong>[REGION — confirm your Railway region]</strong>.
          </li>
          <li>
            <strong>Stripe</strong> — payment processing for shop subscriptions.
            Stripe is a controller in its own right for payment data.
          </li>
          <li>
            <strong>Google (Gmail / Google Workspace)</strong> — sending
            booking confirmations and notification emails.
          </li>
          <li>
            <strong>Google Places</strong> — only if a shop chooses to display
            its Google reviews. This is requested by our server, not by the
            visitor's browser.
          </li>
        </ul>
        <p>
          Some of these process data outside the UK. Where they do, transfers
          are covered by the UK International Data Transfer Addendum or an
          adequacy decision.
        </p>
        <p>Nobody else has access. We do not share data with advertisers.</p>
      </Clause>

      <Clause n={6} title="How long we keep it">
        <ul>
          <li>
            <strong>Shop account data</strong> — for as long as the
            subscription is active, then 30 days, then deleted. Backups are
            purged within a further 30 days.
          </li>
          <li>
            <strong>Customer booking records</strong> — 3 years from the
            appointment date, then automatically deleted, unless the shop
            deletes them sooner.
          </li>
          <li>
            <strong>Password reset links</strong> — 1 hour, stored hashed, and
            invalidated as soon as they are used.
          </li>
          <li>
            <strong>Enquiries from the landing page</strong> — 2 years, so we
            can pick up a conversation you started.
          </li>
          <li>
            <strong>Email delivery logs</strong> — 12 months, so a shop can
            prove a confirmation was sent.
          </li>
        </ul>
        <p>Deleted data cannot be recovered.</p>
      </Clause>

      <Clause n={7} title="Security">
        <ul>
          <li>All traffic is encrypted in transit over HTTPS.</li>
          <li>
            Passwords are hashed with bcrypt (cost 12) and are never stored or
            logged in a readable form. We cannot tell you your password because
            we do not know it.
          </li>
          <li>
            Password reset tokens are stored as SHA-256 hashes, expire in an
            hour and work once.
          </li>
          <li>
            Every database query is scoped to a single shop, so one shop's
            account can never read another's data.
          </li>
          <li>Login and enquiry endpoints are rate limited.</li>
        </ul>
        <p>
          <strong>If a breach occurs</strong> that is likely to risk people's
          rights, we will report it to the ICO within 72 hours of becoming
          aware, and tell affected shops without undue delay so they can inform
          their customers.
        </p>
      </Clause>

      <Clause n={8} title="Cookies">
        <p>
          We use one piece of browser storage: a token that keeps you logged in
          after you sign in. It is strictly necessary for the service to work,
          so no cookie banner is required.
        </p>
        <p>
          <strong>No analytics, advertising or tracking cookies.</strong> We do
          not use Google Analytics or any third-party tracker.
        </p>
        <p>
          Fonts are loaded from Google Fonts, which means your IP address is
          visible to Google when a page loads.
        </p>
      </Clause>

      <Clause n={9} title="Your rights">
        <p>Under UK GDPR you can ask to:</p>
        <ul>
          <li>see what personal data is held about you</li>
          <li>have it corrected if it is wrong</li>
          <li>have it deleted</li>
          <li>get a copy in a portable format</li>
          <li>object to or restrict processing based on legitimate interests</li>
        </ul>
        <p>
          <strong>Customers:</strong> contact the barbershop you booked with —
          they are the controller. If they cannot help, contact us and we will
          assist them.
        </p>
        <p>
          <strong>Shop owners:</strong> email{' '}
          <a href="mailto:support@flobookit.com">support@flobookit.com</a>. We
          respond within one month, free of charge.
        </p>
        <p>
          If you are unhappy with how we handle a request you can complain to
          the Information Commissioner's Office at{' '}
          <a href="https://ico.org.uk" target="_blank" rel="noreferrer">ico.org.uk</a>{' '}
          or on 0303 123 1113.
        </p>
      </Clause>

      <Clause n={10} title="Changes to this policy">
        <p>
          If we change anything material we will email account holders at least
          30 days beforehand and update the date at the top of this page.
        </p>
      </Clause>
    </LegalShell>
  );
}
