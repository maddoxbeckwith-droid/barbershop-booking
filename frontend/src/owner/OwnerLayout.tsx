import { useEffect, useState } from 'react';
import { Outlet, NavLink, Navigate, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import type { Shop } from '../lib/api';
import { useOwnerAuth } from '../lib/auth';
import { Spinner, ErrorNote } from '../components/ui';

export type OwnerContext = { shop: Shop | null; reloadShop: () => void };

/**
 * OWNER SHELL — REBUILT.
 *
 * Three separate bugs met in this file:
 *
 * 1. It destructured `logout` from useOwnerAuth(), which only ever
 *    exposed `clear`. The log-out button threw on click.
 * 2. It rendered a nested <Routes> tree, so `useOutletContext()` in
 *    BookingsCalendar returned null and destructuring `{ shop }` from
 *    null threw during render — React unmounted everything and the
 *    owner saw a white screen. THIS was "owner calendar broken".
 *    It now uses <Outlet context={...} /> the way the child expects.
 * 3. The sidebar used plain <a href> links, so every navigation was a
 *    full page reload: the auth context remounted, every screen refetched
 *    from scratch, and the shop name flickered. Now <NavLink>.
 *
 * Also: the shop name was hardcoded to "Fetcham Barbers" for every
 * tenant, and there was no auth guard — hitting /owner while logged out
 * rendered the shell with a stack of 401s behind it.
 *
 * NEEDS TESTING: log in, click every sidebar item, confirm no full page
 * reloads and no white screens. Then log out and confirm you land on
 * /owner/login.
 */
export default function OwnerLayout() {
  const { token, logout } = useOwnerAuth();
  const navigate = useNavigate();
  const [shop, setShop] = useState<Shop | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const reloadShop = () => {
    if (!token) return;
    setLoading(true);
    api<{ shop: Shop }>('/api/owner/shop', { token })
      .then((d) => { setShop(d.shop); setError(null); })
      .catch((e) => {
        // An expired token should send you to the login screen, not
        // leave you staring at an error you can do nothing about.
        if ((e as ApiError).status === 401) { logout(); return; }
        setError((e as Error).message);
      })
      .finally(() => setLoading(false));
  };

  useEffect(reloadShop, [token]);

  if (!token) return <Navigate to="/owner/login" replace />;

  const nav = [
    { to: '/owner', label: 'Today', end: true },
    { to: '/owner/calendar', label: 'Diary' },
    { to: '/owner/staff', label: 'Barbers' },
    { to: '/owner/services', label: 'Price list' },
    { to: '/owner/hours', label: 'Opening hours' },
    { to: '/owner/settings', label: 'Shop details' },
  ];

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `block whitespace-nowrap px-3 py-2 text-sm transition-colors ${
      isActive ? 'bg-brass/20 text-chalk' : 'text-chalk/70 hover:bg-brass/10 hover:text-chalk'
    }`;

  return (
    // Column on a phone (nav scrolls horizontally across the top),
    // sidebar from `sm` up. The old fixed 192px sidebar ate half a
    // 375px screen.
    <div className="flex min-h-screen flex-col bg-white sm:h-screen sm:flex-row">
      <div className="flex shrink-0 flex-col bg-ink p-4 text-chalk sm:w-52">
        <h1 className="truncate font-display text-xl">
          {shop?.shop_name ?? 'Your shop'}
        </h1>
        {shop?.slug && (
          <a
            href={`/shop/${shop.slug}`}
            target="_blank"
            rel="noreferrer"
            className="mt-1 truncate font-mono text-[11px] text-brass underline underline-offset-2"
          >
            View your website ↗
          </a>
        )}

        <nav className="mt-4 flex gap-1 overflow-x-auto sm:mt-8 sm:flex-1 sm:flex-col sm:gap-0 sm:overflow-visible">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={linkClass}>
              {n.label}
            </NavLink>
          ))}
        </nav>

        <button
          onClick={() => { logout(); navigate('/owner/login'); }}
          className="btn-ghost mt-4 w-full border-chalk/30 py-2 text-sm text-chalk hover:border-chalk"
        >
          Log out
        </button>
      </div>

      <div className="flex-1 overflow-auto p-5 sm:p-8">
        {error && <div className="mb-6"><ErrorNote onRetry={reloadShop}>{error}</ErrorNote></div>}
        {loading && !shop ? (
          <Spinner label="Loading your shop" />
        ) : (
          // The context BookingsCalendar (and anything else) reads with
          // useOutletContext<OwnerContext>().
          <Outlet context={{ shop, reloadShop } satisfies OwnerContext} />
        )}
      </div>
    </div>
  );
}
