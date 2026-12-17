import { createContext, useCallback, useContext, useEffect, useState } from "react";

import { fetchCurrentUser, loginUser, logoutUser } from "../api/auth";
import {
  refreshAccessSession,
  setAccessToken,
  setAuthExpiredListener,
} from "../api/client";
import type { UserMe } from "../types";

interface AuthContextValue {
  user: UserMe | null;
  isLoading: boolean;
  sessionNotice: string | null;
  clearSessionNotice: () => void;
  login: (email: string, password: string) => Promise<UserMe>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<UserMe | null>;
  hasPermission: (code: string) => boolean;
  hasAnyRole: (roles: string[]) => boolean;
  getDefaultDashboardPath: (targetUser?: UserMe | null) => string;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const ROLE_DASHBOARD_MAP: Array<[string, string]> = [
  ["Super Admin", "/dashboard/super-admin"],
  ["Admin", "/dashboard/admin"],
  ["Manager", "/dashboard/manager"],
  ["Employee", "/dashboard/employee"],
  ["User", "/dashboard/user"],
];

export function resolveDashboardPath(targetUser: UserMe | null | undefined): string {
  if (!targetUser) return "/login";
  for (const [roleName, path] of ROLE_DASHBOARD_MAP) {
    if (targetUser.roles.includes(roleName)) {
      return path;
    }
  }
  return "/dashboard/workspace";
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserMe | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  useEffect(() => {
    setAuthExpiredListener((reason?: string) => {
      setAccessToken(null);
      setUser(null);
      if (reason) {
        setSessionNotice(reason);
      }
    });
    return () => setAuthExpiredListener(null);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const refreshed = await refreshAccessSession();
      if (active) {
        setUser(refreshed ? refreshed.user : null);
        setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const clearSessionNotice = useCallback(() => setSessionNotice(null), []);

  const login = useCallback(async (email: string, password: string): Promise<UserMe> => {
    const res = await loginUser({ email, password });
    setAccessToken(res.access_token);
    setUser(res.user);
    setSessionNotice(null);
    return res.user;
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    try {
      await logoutUser();
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const refreshUser = useCallback(async (): Promise<UserMe | null> => {
    const fresh = await fetchCurrentUser();
    setUser(fresh);
    return fresh;
  }, []);

  const hasPermission = useCallback(
    (code: string): boolean => {
      if (!user) return false;
      return user.permissions.includes(code);
    },
    [user]
  );

  const hasAnyRole = useCallback(
    (roles: string[]): boolean => {
      if (!user) return false;
      return roles.some((role) => user.roles.includes(role));
    },
    [user]
  );

  const getDefaultDashboardPath = useCallback(
    (targetUser?: UserMe | null) => resolveDashboardPath(targetUser ?? user),
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        sessionNotice,
        clearSessionNotice,
        login,
        logout,
        refreshUser,
        hasPermission,
        hasAnyRole,
        getDefaultDashboardPath,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
