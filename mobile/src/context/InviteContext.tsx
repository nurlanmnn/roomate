import React, { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { codeFromLink } from '../utils/inviteCode';

const STORAGE_KEY = 'pending_invite_v1';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

interface InviteContextType {
  /** From a link that was opened and not dealt with yet. Outlives sign-up and restarts. */
  pendingCode: string | null;
  /** The join sheet is wanted: a link was opened, or "Join with code" was tapped. */
  joining: boolean;
  startJoining: () => void;
  /** Joined or put away. */
  stopJoining: () => void;
}

const InviteContext = createContext<InviteContextType | undefined>(undefined);

export const InviteProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [pendingCode, setPendingCode] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    let received = false;
    const receive = (url: string | null | undefined): boolean => {
      const code = url ? codeFromLink(url) : null;
      if (!code) return false;
      received = true;
      setPendingCode(code);
      setJoining(true);
      void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ code, savedAt: Date.now() })).catch(() => {});
      return true;
    };
    const subscription = Linking.addEventListener('url', ({ url }) => { receive(url); });
    void (async () => {
      if (receive(await Linking.getInitialURL().catch(() => null))) return;
      try {
        const stored = JSON.parse((await AsyncStorage.getItem(STORAGE_KEY)) ?? 'null');
        if (received || typeof stored?.code !== 'string') return;
        if (Date.now() - stored.savedAt < MAX_AGE_MS) {
          setPendingCode(stored.code);
          setJoining(true);
        } else await AsyncStorage.removeItem(STORAGE_KEY);
      } catch { /* The link can be opened again. */ }
    })();
    return () => subscription.remove();
  }, []);

  const startJoining = useCallback(() => setJoining(true), []);
  const stopJoining = useCallback(() => {
    setJoining(false);
    setPendingCode(null);
    void AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  }, []);

  const value = useMemo(() => ({ pendingCode, joining, startJoining, stopJoining }), [pendingCode, joining, startJoining, stopJoining]);
  return <InviteContext.Provider value={value}>{children}</InviteContext.Provider>;
};

export const useInvitation = () => {
  const context = useContext(InviteContext);
  if (!context) throw new Error('useInvitation must be used within InviteProvider');
  return context;
};
