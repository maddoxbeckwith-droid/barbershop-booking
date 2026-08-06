import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
import { AuthProvider } from './lib/auth';
import ErrorBoundary from './components/ErrorBoundary';

import OwnerLogin from './owner/OwnerLogin';
import OwnerLayout from './owner/OwnerLayout';
import Dashboard from './owner/Dashboard';
import BookingsCalendar from './owner/BookingsCalendar';
import StaffManager from './owner/StaffManager';
import ServicesManager from './owner/ServicesManager';
import HoursManager from './owner/HoursManager';
import ShopSettings from './owner/ShopSettings';

import StaffLogin from './staff/StaffLogin';
import StaffDiary from './staff/StaffDiary';

import ShopSite from './site/ShopSite';
import BookingFlow from './site/BookingFlow';
import BookingView from './site/BookingView';

import LandingPage from './pages/LandingPage';
import OwnerAnalytics from './pages/OwnerAnalytics';
import PasswordReset, { RequestPasswordReset } from './pages/PasswordReset';
import TermsAndConditions from './pages/TermsAndConditions';
import PrivacyPolicy from './pages/PrivacyPolicy';
import Support from './pages/Support';

/**
 * ROUTING — REBUILT.
 *
 * What was broken:
 *   /shop/:slug/* rendered ShopSite and nothing else. ShopSite then
 *   swapped between the site, the booking flow and the confirmation
 *   using local `view` state, and passed props (slug, onBooked) that
 *   BookingFlow and BookingView do not accept — both read the URL.
 *   So after a successful booking, BookingFlow called
 *   navigate('/shop/x/booking/<token>'), the wildcard matched ShopSite
 *   again, ShopSite remounted with view='site', and the customer landed
 *   back on the homepage having never seen their confirmation.
 *
 * Now every screen is a real URL. Back button works, a confirmation can
 * be bookmarked, and the cancel link in the email resolves.
 * NEEDS TESTING: book an appointment end to end and confirm the URL
 * lands on /shop/<slug>/booking/<token> showing "You're booked in".
 */
export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ErrorBoundary>
          <Routes>
            {/* ---- landing page ----
                `/` used to redirect to /owner/login, which meant a
                customer who typed the bare domain landed on a shop
                owner's login form. Now it's the public directory. */}
            <Route path="/" element={<LandingPage />} />

            {/* ---- public shop website ---- */}
            <Route path="/shop/:slug" element={<ShopSite />} />
            <Route path="/shop/:slug/book" element={<BookingFlow />} />
            <Route path="/shop/:slug/booking/:token" element={<BookingView />} />

            {/* ---- owner ---- */}
            <Route path="/owner/login" element={<OwnerLogin />} />
            <Route path="/request-password-reset" element={<RequestPasswordReset />} />
            <Route path="/reset-password" element={<PasswordReset />} />

            {/* ---- legal + support ---- */}
            <Route path="/terms-and-conditions" element={<TermsAndConditions />} />
            <Route path="/privacy-policy" element={<PrivacyPolicy />} />
            <Route path="/support" element={<Support />} />

            <Route path="/owner" element={<OwnerLayout />}>
              <Route index element={<Dashboard />} />
              <Route path="analytics" element={<OwnerAnalytics />} />
              <Route path="calendar" element={<BookingsCalendar />} />
              <Route path="staff" element={<StaffManager />} />
              <Route path="services" element={<ServicesManager />} />
              <Route path="hours" element={<HoursManager />} />
              <Route path="settings" element={<ShopSettings />} />
            </Route>

            {/* ---- staff ---- */}
            <Route path="/staff/login" element={<StaffLogin />} />
            <Route path="/staff" element={<StaffDiary />} />

            <Route path="*" element={<NotFound />} />
          </Routes>
        </ErrorBoundary>
      </AuthProvider>
    </BrowserRouter>
  );
}

function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="font-display text-4xl">Nothing here</h1>
      <p className="text-steel">That address doesn't match a page.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link to="/" className="btn-primary">Find a barber</Link>
        <Link to="/owner/login" className="btn-ghost">Shop login</Link>
      </div>
    </div>
  );
}
