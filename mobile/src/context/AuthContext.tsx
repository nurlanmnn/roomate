import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo, ReactNode } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { User, authApi, NotificationPreferences } from '../api/authApi';
import { apiClient } from '../api/apiClient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { registerPushTokenWithBackend, removePushTokenFromBackend, addNotificationListeners } from '../utils/notifications';
import { logger } from '../utils/logger';
import { prefetch, clearAllCache, hydrateCache } from '../utils/queryCache';
import { householdsApi } from '../api/householdsApi';
import { clearSelectedHousehold } from '../utils/selectedHouseholdStorage';
const PROFILE_KEY = 'auth_profile_v1';
/** Returning to the app re-checks the session at most this often. */
const RECHECK_MS = 5 * 60 * 1000;
/** Signing out must not hang on a bad connection. */
const PUSH_REMOVAL_WAIT_MS = 3000;
let profileQueue: Promise<unknown> = Promise.resolve();

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  authRetryNeeded: boolean;
  retryAuth: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string) => Promise<void>;
  /** After the email code: signs in with what was just typed at sign-up. False when that is no longer known. */
  finishSignup: (email: string) => Promise<boolean>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  updateUser: (user: User) => void;
  updateNotificationPreferences: (updates: Partial<NotificationPreferences>) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authRetryNeeded, setAuthRetryNeeded] = useState(false);
  const userRef = useRef<User | null>(null);
  const sessionGen = useRef(0);
  const checking = useRef(false);
  const checkedAt = useRef(0);
  const hydratedUser = useRef<string | null>(null);
  /** Memory only, and only until the email code is entered. */
  const pendingSignup = useRef<{ email: string; password: string } | null>(null);

  const storeUser = useCallback((next: User) => {
    const safe = { ...next };
    if (safe.avatarUrl?.startsWith('data:')) delete safe.avatarUrl;
    userRef.current = safe;
    setUser(safe);
    const { _id, name, email, isEmailVerified, avatarUrl, notificationPreferences } = safe;
    const profile = JSON.stringify({ _id, name, email, isEmailVerified, avatarUrl, notificationPreferences });
    profileQueue = profileQueue.then(() => AsyncStorage.setItem(PROFILE_KEY, profile)).catch(() => {});
  }, []);

  const updateUser = useCallback((next: User) => {
    const current = userRef.current;
    if (current?._id !== next._id) return;
    // Profile responses omit notification settings; keep the ones we already have.
    storeUser({ ...next, notificationPreferences: next.notificationPreferences ?? current.notificationPreferences });
  }, [storeUser]);

  const clearSession = useCallback(() => {
    sessionGen.current += 1;
    userRef.current = null;
    hydratedUser.current = null;
    setUser(null);
    setAuthRetryNeeded(false);
    setIsLoading(false);
    clearAllCache();
    void clearSelectedHousehold();
    profileQueue = profileQueue.then(() => AsyncStorage.removeItem(PROFILE_KEY)).catch(() => {});
  }, []);

  const prepareUser = useCallback(async (next: User, gen: number) => {
    if (gen !== sessionGen.current) return;
    if (hydratedUser.current !== next._id) {
      if (hydratedUser.current) {
        clearAllCache();
        await clearSelectedHousehold();
        if (gen !== sessionGen.current) return;
      }
      await hydrateCache(next._id);
      if (gen !== sessionGen.current) return;
      hydratedUser.current = next._id;
    }
    storeUser(next);
    setAuthRetryNeeded(false);
    setIsLoading(false);
  }, [storeUser]);

  const retryAuth = useCallback(async () => {
    if (checking.current) return;
    checking.current = true;
    const gen = sessionGen.current;
    try {
      const token = await apiClient.getTokenCached();
      if (gen !== sessionGen.current) return;
      if (!token) {
        clearSession();
        return;
      }
      if (!userRef.current) {
        const raw = await AsyncStorage.getItem(PROFILE_KEY).catch(() => null);
        if (raw) {
          try {
            const cached = JSON.parse(raw) as User;
            if (cached?._id) await prepareUser(cached, gen);
          } catch { /* Validate online if the saved profile is corrupt. */ }
        }
      }
      if (gen !== sessionGen.current) return;
      const currentUser = await authApi.getMe();
      if (gen !== sessionGen.current) return;
      checkedAt.current = Date.now();
      await prepareUser(currentUser, gen);
      if (gen !== sessionGen.current) return;
      registerPushTokenWithBackend().catch((e) => logger.error('Push token registration', e));
    } catch (error) {
      if (gen !== sessionGen.current) return;
      // Only the API's current-token invalidation listener may end a session.
      setAuthRetryNeeded(!userRef.current);
      setIsLoading(false);
    } finally {
      checking.current = false;
    }
  }, [clearSession, prepareUser]);

  useEffect(() => apiClient.onSessionInvalid(clearSession), [clearSession]);
  useEffect(() => { void retryAuth(); }, [retryAuth]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && Date.now() - checkedAt.current > RECHECK_MS) void retryAuth();
    });
    let wasOffline = false;
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = state.isConnected && state.isInternetReachable !== false;
      if (online && wasOffline) void retryAuth();
      wasOffline = !online;
    });
    return () => { sub.remove(); unsubscribe(); };
  }, [retryAuth]);
  useEffect(() => addNotificationListeners(() => {}, () => {}), []);

  const login = useCallback(async (email: string, password: string) => {
    const { user: currentUser } = await authApi.login({ email, password });
    pendingSignup.current = null;
    const gen = ++sessionGen.current;
    clearAllCache();
    hydratedUser.current = null;
    await profileQueue;
    await clearSelectedHousehold();
    await prepareUser(currentUser, gen);
    if (gen !== sessionGen.current) return;
    prefetch('households:list', () => householdsApi.getHouseholds());
    registerPushTokenWithBackend().catch((e) => logger.error('Push token registration', e));
  }, [prepareUser]);

  const signup = useCallback(async (name: string, email: string, password: string) => {
    await authApi.signup({ name, email, password });
    pendingSignup.current = { email, password };
  }, []);

  const finishSignup = useCallback(async (email: string) => {
    const pending = pendingSignup.current;
    if (!pending || pending.email !== email) return false;
    await login(pending.email, pending.password);
    return true;
  }, [login]);

  const logout = useCallback(async () => {
    const gen = sessionGen.current;
    await Promise.race([
      removePushTokenFromBackend().catch((e) => logger.error('Remove push token', e)),
      new Promise((resolve) => setTimeout(resolve, PUSH_REMOVAL_WAIT_MS)),
    ]);
    if (gen !== sessionGen.current) return;
    const clearing = authApi.logout();
    clearSession();
    await clearing;
  }, [clearSession]);

  const refreshUser = useCallback(async () => {
    const gen = sessionGen.current;
    try {
      const next = await authApi.getMe();
      if (gen === sessionGen.current) updateUser(next);
    } catch (error) { logger.error('Failed to refresh user', error); }
  }, [updateUser]);

  const prefSeq = useRef(0);
  const prefQueue = useRef<Promise<unknown>>(Promise.resolve());
  const updateNotificationPreferences = useCallback(async (updates: Partial<NotificationPreferences>) => {
    const previous = userRef.current;
    if (!previous) return;
    const gen = sessionGen.current;
    const merged = { enabled: true, expenses: true, calendar: true, debts: true, household: true, ...previous.notificationPreferences, ...updates };
    updateUser({ ...previous, notificationPreferences: merged });
    // Saved one at a time, so an earlier switch can't come back and undo a later one.
    const latest = ++prefSeq.current;
    const save = prefQueue.current.then(() => {
      if (gen !== sessionGen.current) throw new Error('Signed out');
      return authApi.updateNotificationPreferences(updates);
    });
    prefQueue.current = save.catch(() => {});
    try {
      const res = await save;
      if (gen === sessionGen.current && userRef.current && latest === prefSeq.current) updateUser({ ...userRef.current, notificationPreferences: res.notificationPreferences });
    } catch (error) {
      if (gen !== sessionGen.current) return;
      const now = userRef.current?.notificationPreferences;
      if (userRef.current && now) {
        // Undo only what this change touched.
        const undo = Object.fromEntries(Object.keys(updates).map((k) => [k, previous.notificationPreferences?.[k as keyof NotificationPreferences] ?? true]));
        updateUser({ ...userRef.current, notificationPreferences: { ...now, ...undo } });
      }
      throw error;
    }
  }, [updateUser]);

  const value = useMemo(() => ({ user, isLoading, authRetryNeeded, retryAuth, login, signup, finishSignup, logout, refreshUser, updateUser, updateNotificationPreferences }),
    [user, isLoading, authRetryNeeded, retryAuth, login, signup, finishSignup, logout, refreshUser, updateUser, updateNotificationPreferences]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};
