import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './lib/auth';
import OwnerLogin from './owner/OwnerLogin';
import OwnerLayout from './owner/OwnerLayout';
import StaffLogin from './staff/StaffLogin';
import StaffDiary from './staff/StaffDiary';
import ShopSite from './site/ShopSite';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/owner/login" element={<OwnerLogin />} />
          <Route path="/owner/*" element={<OwnerLayout />} />
          <Route path="/staff/login" element={<StaffLogin />} />
          <Route path="/staff/*" element={<StaffDiary />} />
          <Route path="/shop/:slug/*" element={<ShopSite />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
