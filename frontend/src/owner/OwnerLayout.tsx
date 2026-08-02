import { Routes, Route, useNavigate } from 'react-router-dom';
import { useOwnerAuth } from '../lib/auth';
import Dashboard from './Dashboard';
import StaffManager from './StaffManager';
import ServicesManager from './ServicesManager';
import HoursManager from './HoursManager';
import ShopSettings from './ShopSettings';
import BookingsCalendar from './BookingsCalendar';

export default function OwnerLayout() {
  const { logout } = useOwnerAuth();
  const navigate = useNavigate();

  return (
    <div className="flex h-screen bg-white">
      <div className="w-48 bg-ink text-chalk p-4 flex flex-col">
        <h1 className="font-display text-xl mb-8">Fetcham Barbers</h1>
        <nav className="space-y-2 flex-1">
          <NavLink to="/owner" label="Today" />
          <NavLink to="/owner/calendar" label="Diary" />
          <NavLink to="/owner/staff" label="Barbers" />
          <NavLink to="/owner/services" label="Price list" />
          <NavLink to="/owner/hours" label="Opening hours" />
          <NavLink to="/owner/settings" label="Shop details" />
        </nav>
        <button onClick={() => { logout(); navigate('/owner/login'); }} className="btn-ghost w-full">
          Log out
        </button>
      </div>
      <div className="flex-1 p-8 overflow-auto">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/calendar" element={<BookingsCalendar />} />
          <Route path="/staff" element={<StaffManager />} />
          <Route path="/services" element={<ServicesManager />} />
          <Route path="/hours" element={<HoursManager />} />
          <Route path="/settings" element={<ShopSettings />} />
        </Routes>
      </div>
    </div>
  );
}

function NavLink({ to, label }: { to: string; label: string }) {
  return <a href={to} className="block px-3 py-2 rounded hover:bg-brass/20">{label}</a>;
}
