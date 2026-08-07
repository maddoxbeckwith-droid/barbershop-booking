import { useEffect, useState } from 'react';
import { Outlet, NavLink, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import type { Shop } from '../lib/api';
import { useOwnerAuth } from '../lib/auth';
import { Spinner, ErrorNote } from '../components/ui';

export type OwnerContext = { shop: Shop | null; reloadShop: () => void };

const NAV = [
  { to: '/owner', label: 'Today', end: true },
  { to: '/owner/calendar', label: 'Diary' },
  { to: '/owner/analytics', label: 'Analytics' },
  { to: '/owner/staff', label: 'Barbers' },
  { to: '/owner/services', label: 'Price list' },
  { to: '/owner/hours', label: 'Opening hours' },
  { to: '/owner/settings', label: 'Shop details' },
];

/**
 * OWNER SHELL
 *
 * Desktop: fixed 224px sidebar in ink, content scrolls independently.
 * Mobile:  slim top bar with a hamburger; the nav slides in as a
 *          full-height drawer over a scrim.
 *
 * The previous version put a horizontally-scrolling nav strip at the
 * top on mobile. It worked, but a scrolling row of six links hides half
 * of them off-screen with no affordance — an owner on a phone genuinely
 * could not find "Shop details". A drawer shows all six at once.
 *
 * NEEDS TESTING at 375px: open the drawer, tap each link, confirm it
 * closes on navigation and that the scrim closes it too.
 */
export default function OwnerLayout() {
  const { token, logout } = useOwnerAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [shop, setShop] = useState<Shop | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [navOpen, setNavOpen] = useState(false);

  const reloadShop = () => {
    if (!token) return;
    setLoading(true);
    api<{ shop: Shop }>('/api/owner/shop', { token })
      .then((d) => { setShop(d.shop); setError(null); })
      .catch((e) => {
        if ((e as ApiError).status === 401) { logout(); return; }
        setError((e as Error).message);
      })
      .finally(() => setLoading(false));
  };

  useEffect(reloadShop, [token]);

  // Close the drawer whenever the route changes, and lock the page
  // behind it while it is open.
  useEffect(() => { setNavOpen(false); }, [location.pathname]);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = navOpen ? 'hidden' : prev;
    return () => { document.body.style.overflow = prev; };
  }, [navOpen]);

  if (!token) return <Navigate to="/owner/login" replace />;

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-[44px] items-center rounded-lg px-3.5 text-[15px] transition-colors ${
      isActive
        ? 'bg-brass text-ink font-medium'
        : 'text-cream/70 hover:bg-cream/10 hover:text-cream'
    }`;

  const brand = (
    <>
      <p className="truncate font-display text-xl text-cream">
        {shop?.shop_name ?? 'Your shop'}
      </p>
      {shop?.slug && (
        <a
          href={`/shop/${shop.slug}`}
          target="_blank"
          rel="noreferrer"
          className="mt-1 block truncate font-mono text-[11px] text-brass hover:text-brass-light"
        >
          View your website ↗
        </a>
      )}
    </>
  );

  const navLinks = (
    <nav className="flex flex-col gap-1">
      {NAV.map((n) => (
        <NavLink key={n.to} to={n.to} end={n.end} className={linkClass}>
          {n.label}
        </NavLink>
      ))}
    </nav>
  );

  const logOutButton = (
    <button
      onClick={() => { logout(); navigate('/owner/login'); }}
      className="btn-ghost w-full border-cream/20 bg-transparent text-cream hover:border-cream hover:bg-cream/10"
    >
      Log out
    </button>
  );

  return (
    <div className="min-h-screen bg-cream-light lg:flex lg:h-screen">
      {/* ---------------- MOBILE TOP BAR ---------------- */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 bg-ink px-4 py-3 lg:hidden">
        <div className="min-w-0">{brand}</div>
        <button
          onClick={() => setNavOpen(true)}
          aria-label="Open menu"
          aria-expanded={navOpen}
          className="flex h-11 w-11 shrink-0 flex-col items-center justify-center gap-1.5 rounded-lg text-cream transition-colors hover:bg-cream/10"
        >
          <span className="block h-0.5 w-5 bg-current" />
          <span className="block h-0.5 w-5 bg-current" />
          <span className="block h-0.5 w-5 bg-current" />
        </button>
      </header>

      {/* ---------------- MOBILE DRAWER ---------------- */}
      {navOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 animate-fade-in bg-ink-900/60 backdrop-blur-sm"
            onClick={() => setNavOpen(false)}
          />
          <div className="absolute inset-y-0 right-0 flex w-72 max-w-[85vw] flex-col bg-ink p-4 shadow-lift">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">{brand}</div>
              <button
                onClick={() => setNavOpen(false)}
                aria-label="Close menu"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-2xl leading-none text-cream/70 transition-colors hover:bg-cream/10 hover:text-cream"
              >
                &times;
              </button>
            </div>
            <div className="mt-8 flex-1">{navLinks}</div>
            {logOutButton}
          </div>
        </div>
      )}

      {/* ---------------- DESKTOP SIDEBAR ---------------- */}
      <aside className="hidden shrink-0 flex-col bg-ink p-4 lg:flex lg:w-56">
        <div className="min-w-0">{brand}</div>
        <div className="mt-8 flex-1">{navLinks}</div>
        <div className="mb-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-cream/35">
          <a href="/terms-and-conditions" className="hover:text-cream/70">Terms</a>
          <a href="/privacy-policy" className="hover:text-cream/70">Privacy</a>
          <a href="/support" className="hover:text-cream/70">Support</a>
        </div>
        {logOutButton}
      </aside>

      {/* ---------------- CONTENT ---------------- */}
      <main className="flex-1 overflow-auto bg-cream px-5 py-6 sm:px-8 sm:py-8">
        {error && <div className="mb-6"><ErrorNote onRetry={reloadShop}>{error}</ErrorNote></div>}
        {loading && !shop ? (
          <Spinner label="Loading your shop" />
        ) : (
          <div className="animate-fade-in">
            <Outlet context={{ shop, reloadShop } satisfies OwnerContext} />
          </div>
        )}
      </main>
    </div>
  );
}
