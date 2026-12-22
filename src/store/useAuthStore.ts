import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

// Key versioning forces immediate logout across all existing sessions/devices
const AUTH_KEY = 'arcanjo_system_auth_v2';

interface AuthState {
  isAuthenticated: boolean;
  login: (password: string) => Promise<boolean>;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      isAuthenticated: false,
      // A senha é conferida no servidor (/api/login) — nunca fica no JS público.
      login: async (password: string) => {
        try {
          const res = await fetch('/api/login', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ password }),
          });
          const data = (await res.json().catch(() => ({}))) as { ok?: boolean };
          if (res.ok && data.ok) {
            set({ isAuthenticated: true });
            return true;
          }
        } catch {
          // rede fora — trata como senha não conferida
        }
        return false;
      },
      logout: () => {
        set({ isAuthenticated: false });
      },
    }),
    {
      name: AUTH_KEY,
      storage: createJSONStorage(() => localStorage),
    }
  )
);
