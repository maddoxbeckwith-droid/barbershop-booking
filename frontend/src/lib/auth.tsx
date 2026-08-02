import { createContext, useContext, useState, ReactNode } from 'react';

function useTokenStore(key: string) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(key));
  return {
    token,
    save: (t: string) => { localStorage.setItem(key, t); setToken(t); },
    clear: () => { localStorage.removeItem(key); setToken(null); },
  };
}

type AuthValue = ReturnType<typeof useTokenStore>;
const OwnerCtx = createContext<AuthValue | null>(null);
const StaffCtx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const owner = useTokenStore('bb_owner_token');
  const staff = useTokenStore('bb_staff_token');
  return (
    <OwnerCtx.Provider value={owner}>
      <StaffCtx.Provider value={staff}>{children}</StaffCtx.Provider>
    </OwnerCtx.Provider>
  );
}

export const useOwnerAuth = () => {
  const v = useContext(OwnerCtx);
  if (!v) throw new Error('useOwnerAuth must be used inside AuthProvider');
  return v;
};
export const useStaffAuth = () => {
  const v = useContext(StaffCtx);
  if (!v) throw new Error('useStaffAuth must be used inside AuthProvider');
  return v;
};
