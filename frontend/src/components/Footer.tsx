import { Link } from 'react-router-dom';

/**
 * One footer, used by the landing page and every legal/support page.
 *
 * The legal links are the point: T&Cs and a privacy policy that are
 * reachable from one page and invisible from the rest are worth very
 * little, and a customer looking for how to complain will look here.
 */
export default function Footer({ compact = false }: { compact?: boolean }) {
  const year = new Date().getFullYear();

  if (compact) {
    return (
      <footer className="border-t border-steel/15 bg-cream px-6 py-8">
        <div className="container-page flex flex-col items-center justify-between gap-4 text-[13px] text-steel sm:flex-row">
          <p>© {year} FLOBOOKIT</p>
          <nav className="flex flex-wrap justify-center gap-x-5 gap-y-2">
            <Link to="/terms-and-conditions" className="hover:text-ink">Terms &amp; Conditions</Link>
            <Link to="/privacy-policy" className="hover:text-ink">Privacy Policy</Link>
            <Link to="/support" className="hover:text-ink">Support</Link>
          </nav>
        </div>
      </footer>
    );
  }

  return (
    <footer className="bg-ink-900 px-6 py-14 text-cream">
      <div className="container-page">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Link to="/" className="font-display text-xl">
              FLO<span className="text-brass">BOOKIT</span>
            </Link>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-cream/50">
              Online booking for independent barbershops. Built for one chair or six.
            </p>
          </div>

          <div>
            <p className="label text-brass">Customers</p>
            <ul className="mt-3 space-y-2 text-sm text-cream/60">
              <li><Link to="/#directory" className="hover:text-cream">Find a barber</Link></li>
              <li><Link to="/support" className="hover:text-cream">Help</Link></li>
            </ul>
          </div>

          <div>
            <p className="label text-brass">Barbershops</p>
            <ul className="mt-3 space-y-2 text-sm text-cream/60">
              <li><Link to="/#for-barbers" className="hover:text-cream">Join FLOBOOKIT</Link></li>
              <li><Link to="/owner/login" className="hover:text-cream">Shop login</Link></li>
              <li><Link to="/staff/login" className="hover:text-cream">Barber login</Link></li>
              <li><Link to="/request-password-reset" className="hover:text-cream">Forgot password</Link></li>
            </ul>
          </div>

          <div>
            <p className="label text-brass">Legal &amp; support</p>
            <ul className="mt-3 space-y-2 text-sm text-cream/60">
              <li><Link to="/terms-and-conditions" className="hover:text-cream">Terms &amp; Conditions</Link></li>
              <li><Link to="/privacy-policy" className="hover:text-cream">Privacy Policy</Link></li>
              <li><Link to="/support" className="hover:text-cream">Support</Link></li>
              <li>
                <a href="mailto:support@flobookit.com" className="break-all hover:text-cream">
                  support@flobookit.com
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-cream/10 pt-6 text-[13px] text-cream/40 sm:flex-row">
          <p>© {year} FLOBOOKIT. All rights reserved.</p>
          <p>Made for barbers who'd rather be cutting hair.</p>
        </div>
      </div>
    </footer>
  );
}
