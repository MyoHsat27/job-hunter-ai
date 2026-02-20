"use client";

import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
} from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { LoginForm } from "@/components/features/login-form";
import { RegisterForm } from "@/components/features/register-form";
import { useAuthStore } from "@/stores/auth-store";

interface AuthModalContextValue {
  openLoginModal: (opts?: { onSuccess?: () => void }) => void;
  closeModal: () => void;
  isAuthenticated: boolean;
  hydrated: boolean;
  requireAuth: (action: () => void) => void;
}

const AuthModalContext = createContext<AuthModalContextValue>({
  openLoginModal: () => {},
  closeModal: () => {},
  isAuthenticated: false,
  hydrated: false,
  requireAuth: () => {},
});

export function AuthModalProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [onSuccessCallback, setOnSuccessCallback] = useState<
    (() => void) | null
  >(null);
  const { isAuthenticated, hydrated, hydrate, logout } = useAuthStore();

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  // Listen for 401 events from axios interceptor
  useEffect(() => {
    const handler = () => {
      logout();
      setMode("login");
      setOnSuccessCallback(null);
      setIsOpen(true);
    };
    window.addEventListener("auth:unauthorized", handler);
    return () => window.removeEventListener("auth:unauthorized", handler);
  }, [logout]);

  const openLoginModal = useCallback(
    (opts?: { onSuccess?: () => void }) => {
      setMode("login");
      setOnSuccessCallback(() => opts?.onSuccess ?? null);
      setIsOpen(true);
    },
    [],
  );

  const closeModal = useCallback(() => {
    setIsOpen(false);
    setOnSuccessCallback(null);
  }, []);

  const handleLoginSuccess = useCallback(() => {
    setIsOpen(false);
    onSuccessCallback?.();
    setOnSuccessCallback(null);
  }, [onSuccessCallback]);

  const requireAuth = useCallback(
    (action: () => void) => {
      if (isAuthenticated) {
        action();
      } else {
        openLoginModal({ onSuccess: action });
      }
    },
    [isAuthenticated, openLoginModal],
  );

  return (
    <AuthModalContext.Provider
      value={{ openLoginModal, closeModal, isAuthenticated, hydrated, requireAuth }}
    >
      {children}
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {mode === "login" ? "Sign in" : "Create account"}
            </DialogTitle>
            <DialogDescription>
              {mode === "login"
                ? "Sign in to access this feature."
                : "Create an account to get started."}
            </DialogDescription>
          </DialogHeader>
          {mode === "login" ? (
            <>
              <LoginForm onSuccess={handleLoginSuccess} />
              <p className="text-center text-sm text-muted-foreground">
                No account?{" "}
                <button
                  type="button"
                  onClick={() => setMode("register")}
                  className="font-medium text-primary hover:underline"
                >
                  Sign up
                </button>
              </p>
            </>
          ) : (
            <>
              <RegisterForm onSuccess={() => setMode("login")} />
              <p className="text-center text-sm text-muted-foreground">
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => setMode("login")}
                  className="font-medium text-primary hover:underline"
                >
                  Sign in
                </button>
              </p>
            </>
          )}
        </DialogContent>
      </Dialog>
    </AuthModalContext.Provider>
  );
}

export const useAuthModal = () => useContext(AuthModalContext);
