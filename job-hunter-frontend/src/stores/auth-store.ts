import { create } from "zustand";

interface AuthState {
  token: string | null;
  isAuthenticated: boolean;
  hydrated: boolean;
  setToken: (token: string) => void;
  logout: () => void;
  hydrate: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  token: null,
  isAuthenticated: false,
  hydrated: false,
  setToken: (token) => {
    localStorage.setItem("access_token", token);
    set({ token, isAuthenticated: true, hydrated: true });
  },
  logout: () => {
    localStorage.removeItem("access_token");
    set({ token: null, isAuthenticated: false });
  },
  hydrate: () => {
    const token = localStorage.getItem("access_token");
    if (token) {
      set({ token, isAuthenticated: true, hydrated: true });
    } else {
      set({ hydrated: true });
    }
  },
}));
