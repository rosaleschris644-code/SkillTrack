"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { parseSafeUser, type SafeUser } from "@/lib/auth/types";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

export interface AuthContextValue {
  status: AuthStatus;
  user: SafeUser | null;
  sessionError: string | null;
  isLoggingOut: boolean;
  acceptUser: (user: SafeUser) => void;
  reloadSession: () => Promise<void>;
  logout: () => Promise<boolean>;
}

export const AuthContext = createContext<AuthContextValue | undefined>(
  undefined,
);

const SESSION_ERROR = "We could not restore your session. Please try again.";
const LOGOUT_ERROR = "We could not sign you out. Please try again.";

function isAuthenticationFailure(status: number): boolean {
  return status === 400 || status === 401 || status === 403;
}

async function parseUserResponse(response: Response): Promise<SafeUser | null> {
  try {
    return parseSafeUser(await response.json());
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<SafeUser | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const mountedRef = useRef(false);
  const requestGenerationRef = useRef(0);
  const requestControllerRef = useRef<AbortController | null>(null);
  const logoutInProgressRef = useRef(false);

  const cancelActiveRequest = useCallback(() => {
    requestGenerationRef.current += 1;
    requestControllerRef.current?.abort();
    requestControllerRef.current = null;
  }, []);

  const reloadSession = useCallback(async () => {
    const generation = requestGenerationRef.current + 1;
    requestGenerationRef.current = generation;
    requestControllerRef.current?.abort();

    const controller = new AbortController();
    requestControllerRef.current = controller;

    const isCurrent = () =>
      mountedRef.current &&
      !controller.signal.aborted &&
      requestGenerationRef.current === generation;

    const setUnauthenticated = (error: string | null = null) => {
      if (!isCurrent()) {
        return;
      }

      setUser(null);
      setStatus("unauthenticated");
      setSessionError(error);
    };

    if (isCurrent()) {
      setStatus("loading");
      setSessionError(null);
    }

    try {
      let meResponse = await fetch("/api/auth/me", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
      });

      if (meResponse.status === 401) {
        const refreshResponse = await fetch("/api/auth/refresh", {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });

        if (refreshResponse.status === 204) {
          meResponse = await fetch("/api/auth/me", {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
            signal: controller.signal,
          });
        } else {
          setUnauthenticated(
            isAuthenticationFailure(refreshResponse.status)
              ? null
              : SESSION_ERROR,
          );
          return;
        }
      }

      if (meResponse.status === 200) {
        const safeUser = await parseUserResponse(meResponse);
        if (!safeUser) {
          setUnauthenticated(SESSION_ERROR);
          return;
        }

        if (isCurrent()) {
          setUser(safeUser);
          setStatus("authenticated");
          setSessionError(null);
        }
        return;
      }

      if (isAuthenticationFailure(meResponse.status)) {
        setUnauthenticated();
        return;
      }

      setUnauthenticated(SESSION_ERROR);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }

      setUnauthenticated(SESSION_ERROR);
    } finally {
      if (isCurrent()) {
        requestControllerRef.current = null;
      }
    }
  }, []);

  const acceptUser = useCallback(
    (nextUser: SafeUser) => {
      const safeUser = parseSafeUser(nextUser);
      if (!safeUser) {
        return;
      }

      cancelActiveRequest();
      setUser(safeUser);
      setStatus("authenticated");
      setSessionError(null);
    },
    [cancelActiveRequest],
  );

  const logout = useCallback(async () => {
    if (logoutInProgressRef.current) {
      return false;
    }

    logoutInProgressRef.current = true;
    cancelActiveRequest();
    const generation = requestGenerationRef.current;
    setIsLoggingOut(true);
    setSessionError(null);

    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });

      if (!mountedRef.current || requestGenerationRef.current !== generation) {
        return false;
      }

      if (response.status === 204) {
        setUser(null);
        setStatus("unauthenticated");
        setSessionError(null);
        return true;
      } else {
        setSessionError(LOGOUT_ERROR);
      }
    } catch {
      if (mountedRef.current && requestGenerationRef.current === generation) {
        setSessionError(LOGOUT_ERROR);
      }
    } finally {
      logoutInProgressRef.current = false;
      if (mountedRef.current && requestGenerationRef.current === generation) {
        setIsLoggingOut(false);
      }
    }

    return false;
  }, [cancelActiveRequest]);

  useEffect(() => {
    mountedRef.current = true;
    const bootstrapTimer = window.setTimeout(() => {
      void reloadSession();
    }, 0);

    return () => {
      mountedRef.current = false;
      window.clearTimeout(bootstrapTimer);
      cancelActiveRequest();
    };
  }, [cancelActiveRequest, reloadSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      sessionError,
      isLoggingOut,
      acceptUser,
      reloadSession,
      logout,
    }),
    [
      acceptUser,
      isLoggingOut,
      logout,
      reloadSession,
      sessionError,
      status,
      user,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
