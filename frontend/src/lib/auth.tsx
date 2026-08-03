import { createContext, useContext, useState, ReactNode } from 'react';

/**
 * localStorage can throw (Safari private mode, storage disabled by
 * policy). An exception here used to take the whole app down before
 * anything rendered — a white screen with no console error the user
 * would think to look for.
 */
const safeGet = (key: string): string | null => {
  try { return localStorage.getItem(key); } catch { return null; }
};
const safeSet = (key: string, value: string) => {
  try { localStorage.setItem(key, value); } catch { /* session-only login */ }
};
const safeDel = (key: string) => {
  try { localStorage.removeItem(key); } catch { /* nothing to do */ }
};

function useTokenStore(key: string) {
  const [token, setToken] = useState<string | null>(() => safeGet(key));
  const clear = () => { safeDel(key); setToken(null); };
  return {
    token,
    save: (t: string) => { safeSet(key, t); setToken(t); },
    clear,
    /**
     * FIXED: OwnerLayout destructured `logout` from this hook, but the
     * store only ever exposed `clear`. `logout` was undefined, so the
     * log-out button threw "logout is not a function" and did nothing.
     * Both names now work.
     */
    logout: clear,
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
