import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useNavigate } from "react-router";

import {
  clearActiveRole as clearStoredActiveRole,
  getActiveRole as getStoredActiveRole,
  setActiveRole as persistActiveRole,
} from "~/lib/active-role";
import { ApiError, apiFetch, UNAUTHORIZED_EVENT } from "~/lib/api-client";
import { clearAuthToken, getAuthToken, setAuthToken } from "~/lib/auth-token";
import { postAuthPath } from "~/lib/capabilities";
import { parseRoles, type Role } from "~/lib/roles";
import {
  applyFontScale,
  type FontScale,
  type JobListLayout,
  type JobListSort,
  type JobListSortDirection,
  parseUserSettings,
  saveFontScale,
  saveJobListLayout,
  saveJobListSort,
  saveJobListSortDirection,
  saveShowCompletedJobs,
  type UserSettings,
} from "~/lib/user-settings";

export type AuthUser = {
  id: number;
  name: string;
  email: string;
  google_id: string | null;
  email_verified_at: string | null;
  roles: Role[];
  /** Always set: defaults when the API sends none (older API, or nothing saved yet). */
  settings: UserSettings;
};

type AuthStatus = "loading" | "authenticated" | "unauthenticated";

type AuthContextValue = {
  user: AuthUser | null;
  status: AuthStatus;
  activeRole: Role | null;
  postAuthPath: string;
  loginWithCredential: (idToken: string) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  /**
   * Saves the preference through PATCH /me and, once the API has accepted it,
   * updates `user.settings`. Rejects (leaving `user` untouched) when the save fails.
   */
  setShowCompletedJobs: (show: boolean) => Promise<void>;
  /**
   * Saves the preferred job list order through PATCH /me and updates
   * `user.settings` once accepted. Rejects (leaving `user` untouched) on failure.
   */
  setJobListSort: (sort: JobListSort) => Promise<void>;
  /**
   * Saves newest-first or oldest-first through PATCH /me and updates
   * `user.settings` once accepted. Rejects (leaving `user` untouched) on failure.
   */
  setJobListSortDirection: (direction: JobListSortDirection) => Promise<void>;
  /**
   * Saves the preferred Jobs board layout through PATCH /me and updates
   * `user.settings` once accepted. Rejects (leaving `user` untouched) on failure.
   */
  setJobListLayout: (layout: JobListLayout) => Promise<void>;
  /**
   * Applies the text size immediately, then saves it through PATCH /me and
   * updates `user.settings` once accepted. Rejects (reverting the applied
   * scale to the previous setting) when the save fails.
   */
  setFontScale: (fontScale: FontScale) => Promise<void>;
  setActiveRole: (role: Role) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

async function fetchMe(token?: string): Promise<AuthUser> {
  const user = await apiFetch<
    Omit<AuthUser, "roles" | "settings"> & {
      roles?: string[];
      settings?: unknown;
    }
  >("/me", {
    token,
    // During login we pass the Google ID token explicitly before it is stored.
  });

  return {
    ...user,
    roles: parseRoles(user.roles),
    settings: parseUserSettings(user.settings),
  };
}

function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

function resolveActiveRole(roles: Role[], stored: Role | null): Role | null {
  if (roles.length === 0) {
    return null;
  }

  const [onlyRole] = roles;
  if (roles.length === 1 && onlyRole) {
    return onlyRole;
  }

  if (stored && roles.includes(stored)) {
    return stored;
  }

  return null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [activeRole, setActiveRoleState] = useState<Role | null>(null);
  const navigate = useNavigate();

  const applyAuthenticatedUser = useCallback((nextUser: AuthUser) => {
    const nextRole = resolveActiveRole(nextUser.roles, getStoredActiveRole());
    applyFontScale(nextUser.settings.fontScale);
    setUser(nextUser);
    setActiveRoleState(nextRole);
    setStatus("authenticated");
    if (!nextRole) {
      clearStoredActiveRole();
      return;
    }
    persistActiveRole(nextRole);
  }, []);

  const clearSession = useCallback(() => {
    clearAuthToken();
    clearStoredActiveRole();
    applyFontScale("default");
    setUser(null);
    setActiveRoleState(null);
    setStatus("unauthenticated");
  }, []);

  const refreshUser = useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      clearSession();
      return;
    }

    try {
      const me = await fetchMe(token);
      applyAuthenticatedUser(me);
    } catch (error) {
      if (isUnauthorized(error)) {
        clearSession();
        return;
      }

      // Keep the session on transient failures (network, 5xx, invalid JSON).
      setStatus("authenticated");
    }
  }, [applyAuthenticatedUser, clearSession]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    const onUnauthorized = () => {
      clearSession();
    };

    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => {
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    };
  }, [clearSession]);

  const loginWithCredential = useCallback(
    async (idToken: string) => {
      const me = await fetchMe(idToken);
      setAuthToken(idToken);
      applyAuthenticatedUser(me);
    },
    [applyAuthenticatedUser],
  );

  const logout = useCallback(() => {
    clearSession();
    navigate("/login", { replace: true });
  }, [clearSession, navigate]);

  const setActiveRole = useCallback(
    (role: Role) => {
      if (!user?.roles.includes(role)) {
        return;
      }
      persistActiveRole(role);
      setActiveRoleState(role);
    },
    [user],
  );

  const setShowCompletedJobs = useCallback(async (show: boolean) => {
    const settings = await saveShowCompletedJobs(show);
    setUser((current) => (current ? { ...current, settings } : current));
  }, []);

  const setJobListSort = useCallback(async (sort: JobListSort) => {
    const settings = await saveJobListSort(sort);
    setUser((current) => (current ? { ...current, settings } : current));
  }, []);

  const setJobListSortDirection = useCallback(
    async (direction: JobListSortDirection) => {
      const settings = await saveJobListSortDirection(direction);
      setUser((current) => (current ? { ...current, settings } : current));
    },
    [],
  );

  const setJobListLayout = useCallback(async (layout: JobListLayout) => {
    const settings = await saveJobListLayout(layout);
    setUser((current) => (current ? { ...current, settings } : current));
  }, []);

  const setFontScale = useCallback(
    async (fontScale: FontScale) => {
      const previous = user?.settings.fontScale ?? "default";
      applyFontScale(fontScale);
      try {
        const settings = await saveFontScale(fontScale);
        applyFontScale(settings.fontScale);
        setUser((current) => (current ? { ...current, settings } : current));
      } catch (error) {
        applyFontScale(previous);
        throw error;
      }
    },
    [user?.settings.fontScale],
  );

  const destination = useMemo(
    () => postAuthPath(user?.roles ?? [], activeRole),
    [user, activeRole],
  );

  const value = useMemo(
    () => ({
      user,
      status,
      activeRole,
      postAuthPath: destination,
      loginWithCredential,
      logout,
      refreshUser,
      setShowCompletedJobs,
      setJobListSort,
      setJobListSortDirection,
      setJobListLayout,
      setFontScale,
      setActiveRole,
    }),
    [
      user,
      status,
      activeRole,
      destination,
      loginWithCredential,
      logout,
      refreshUser,
      setShowCompletedJobs,
      setJobListSort,
      setJobListSortDirection,
      setJobListLayout,
      setFontScale,
      setActiveRole,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
