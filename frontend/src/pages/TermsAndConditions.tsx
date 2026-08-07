import LegalShell, { Clause } from '../components/LegalShell';

/**
 * TEMPLATE — NOT LEGAL ADVICE.
 *
 * I am not a lawyer. This is a competent starting draft of what you
 * described, but three clauses carry real risk under English law and
 * are flagged in CHANGELOG-FEATURES.md: the early-termination charge
 * (penalty doctrine), the liability cap (UCTA 1977 reasonableness),
 * and deleting customer data on cancellation (conflicts with your
 * customers' own record-keeping duties). Have a solicitor read it
 * before you take money.
 *
 * Everything in [SQUARE BRACKETS] must be filled in before launch.
 */
export default function TermsAndConditions() {
  return (
    <LegalShell
      title="Terms & Conditions"
      updated="4 August 2026"
      contents={[
        'Who we are and what we provide',
        'Subscription, minimum term and cancellation',
        'Your data, and what happens when you leave',
        'Payment',
        'Service availability and our liability',
        'Acceptable use and your responsibilities',
        'Intellectual property',
        'Changes to these terms',
        'Governing law',
      ]}
      intro={
        <p>
          These terms govern your use of FLOBOOKIT, an online booking platform
          for barbershops. By creating a shop or paying a subscription you
          agree to them. Please read them — particularly section 2, which
          covers the minimum term, and section 3, which covers what happens
          to your data if you leave.
        </p>
      }
    >
      <Clause n={1} title="Who we are and what we provide">
        <p>
          FLOBOOKIT is operated by <strong>[COMPANY LEGAL NAME]</strong>,
          a company registered in England and Wales
          (number <strong>[COMPANY NUMBER]</strong>), registered office
          <strong> [REGISTERED ADDRESS]</strong>. "We", "us" and "FLOBOOKIT"
          mean that company. "You" means the barbershop that holds the account.
        </p>
        <p>FLOBOOKIT provides a hosted platform that lets you:</p>
        <ul>
          <li>publish a public booking page for your shop</li>
          <li>manage barbers, services, prices and opening hours</li>
          <li>take and manage customer bookings</li>
          <li>send automated booking confirmations</li>
          <li>view analytics about your bookings and revenue</li>
        </ul>
        <p>
          These terms are between businesses. Consumer cancellation rights
          under the Consumer Contracts Regulations do not apply.
        </p>
      </Clause>

      <Clause n={2} title="Subscription, minimum term and cancellation">
        <p>
          The subscription is <strong>£99 per month</strong>, billed monthly in
          advance, with a <strong>minimum term of 6 months</strong> from the
          date your shop goes live.
        </p>
        <ul>
          <li>
            <strong>During the minimum term.</strong> You may stop using the
            service at any time, but the remaining months of the 6-month term
            remain payable. We will invoice them as they fall due, or in one
            sum, at our option. Nothing already paid is refunded.
          </li>
          <li>
            <strong>After the minimum term.</strong> The subscription continues
            month to month. Either of us may end it by giving{' '}
            <strong>one month's written notice</strong>. Your service continues
            to the end of that notice period.
          </li>
          <li>
            <strong>Price changes.</strong> We will give at least 30 days'
            notice in writing before any price change. If you do not accept it
            you may cancel with effect from the date the change takes effect.
          </li>
        </ul>
        <p>
          This charge reflects our legitimate interest in recovering the cost
          of setting up and supporting your shop, which is incurred at the
          start of the term rather than spread across it. To cancel, email{' '}
          <a href="mailto:support@flobookit.com">support@flobookit.com</a> from
          the address on the account.
        </p>
      </Clause>

      <Clause n={3} title="Your data, and what happens when you leave">
        <p>
          <strong>Export your data before you cancel.</strong> This is the most
          important sentence in these terms.
        </p>
        <ul>
          <li>
            While your subscription is active, your shop data and your
            customers' booking records remain available to you.
          </li>
          <li>
            After your subscription ends we keep your data for{' '}
            <strong>30 days</strong>, during which you can ask us to export it.
            After that it is permanently deleted from our live systems, and
            from backups within a further 30 days.
          </li>
          <li>
            <strong>Deleted data cannot be recovered.</strong> Not by us, not
            by you, not by anyone.
          </li>
          <li>
            You are responsible for keeping any records you are separately
            required to keep — HMRC, for example, expects businesses to retain
            transaction records for six years. Do not rely on FLOBOOKIT as
            your only copy.
          </li>
        </ul>
        <p>
          You can request an export at any time by emailing{' '}
          <a href="mailto:support@flobookit.com">support@flobookit.com</a>. We
          aim to provide it within 7 days.
        </p>
      </Clause>

      <Clause n={4} title="Payment">
        <p>
          Payments are processed by <strong>Stripe</strong>. We do not receive
          or store your card details. Your use of Stripe is also subject to
          Stripe's own terms.
        </p>
        <ul>
          <li>The subscription renews automatically each month until cancelled.</li>
          <li>
            If a payment fails we will tell you and retry. If it remains unpaid
            after <strong>14 days</strong> we may suspend your shop's booking
            page. We will not delete data during a suspension.
          </li>
          <li>
            We are not responsible for failures, delays or disputes arising
            from Stripe or your bank, but we will help you resolve them.
          </li>
        </ul>
      </Clause>

      <Clause n={5} title="Service availability and our liability">
        <p>
          We work hard to keep FLOBOOKIT running and to fix problems quickly,
          but the service is provided <strong>"as is"</strong> and we do not
          offer a guaranteed uptime figure.
        </p>
        <p>
          Nothing in these terms limits or excludes our liability for death or
          personal injury caused by our negligence, for fraud or fraudulent
          misrepresentation, or for anything else that cannot lawfully be
          limited.
        </p>
        <p>Subject to that:</p>
        <ul>
          <li>
            We are not liable for loss of profit, loss of business, loss of
            goodwill or indirect or consequential loss.
          </li>
          <li>
            Our total liability arising from the service in any 12-month period
            is limited to <strong>the total fees you paid us in the 12 months
            before the claim arose</strong>.
          </li>
        </ul>
        <p>
          We think that limit is reasonable given what you pay and that you can
          keep your own records. If you need broader cover, tell us before
          signing up and we will discuss it.
        </p>
      </Clause>

      <Clause n={6} title="Acceptable use and your responsibilities">
        <p>You must not use FLOBOOKIT to:</p>
        <ul>
          <li>harass, threaten or abuse anyone</li>
          <li>publish illegal, obscene or misleading content</li>
          <li>misuse customer data, or contact customers for anything other than their booking without a lawful basis</li>
          <li>attempt to gain unauthorised access to the platform or other shops' data</li>
        </ul>
        <p>
          You are responsible for what your staff do with their access, for
          keeping your passwords secure, and for handling your customers'
          personal data lawfully — see section 4 of the{' '}
          <a href="/privacy-policy">Privacy Policy</a>, which explains that you
          are the data controller for your customers.
        </p>
        <p>
          We may suspend or terminate an account that breaches this section. We
          will tell you why, and where it is reasonable to do so we will give
          you a chance to put it right first.
        </p>
      </Clause>

      <Clause n={7} title="Intellectual property">
        <p>
          We own the FLOBOOKIT platform, its code, design and branding. You get
          a non-exclusive, non-transferable licence to use it for your shop for
          as long as your subscription lasts.
        </p>
        <p>
          <strong>You own your content</strong> — your shop name, logo, photos,
          service descriptions and your customer records. You grant us only the
          licence we need to host and display them as part of providing the
          service, including listing your shop in the public directory. You can
          ask us to remove your shop from the directory at any time.
        </p>
      </Clause>

      <Clause n={8} title="Changes to these terms">
        <p>
          We may update these terms. For anything material we will give you at
          least <strong>30 days' notice</strong> by email. If you do not accept
          a change you may cancel before it takes effect, and if you are inside
          your minimum term the early-termination charge in section 2 will not
          apply.
        </p>
      </Clause>

      <Clause n={9} title="Governing law">
        <p>
          These terms and any dispute arising from them are governed by the law
          of England and Wales, and the courts of England and Wales have
          exclusive jurisdiction.
        </p>
        <p>
          Before starting proceedings, please email{' '}
          <a href="mailto:support@flobookit.com">support@flobookit.com</a> — we
          would much rather sort it out directly.
        </p>
      </Clause>
    </LegalShell>
  );
}
