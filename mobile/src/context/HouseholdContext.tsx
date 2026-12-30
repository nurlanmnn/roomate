import React, { createContext, useContext, useState, ReactNode, useCallback, useEffect, useMemo, useRef } from 'react';
import { Household, householdsApi } from '../api/householdsApi';
import { fetchHomeDashboard, homeDashboardKey } from '../api/homeDashboard';
import { getCached, subscribe } from '../utils/queryCache';
import { AppState } from 'react-native';
import { useAuth } from './AuthContext';
import { readSelectedHousehold, storeSelectedHousehold, selectedHouseholdGeneration } from '../utils/selectedHouseholdStorage';
export { SELECTED_HOUSEHOLD_STORAGE_KEY } from '../utils/selectedHouseholdStorage';

interface HouseholdContextType {
  selectedHousehold: Household | null;
  isHydrating: boolean;
  setSelectedHousehold: (household: Household | null) => void;
  /** Picks up what others changed: who joined or left, the owner, the name. */
  refreshHousehold: () => Promise<void>;
}

/** Lets a burst of changes (checking off items) settle into one refresh. */
const REWARM_DELAY_MS = 800;

const HouseholdContext = createContext<HouseholdContextType | undefined>(undefined);
const stripInlineAvatars = (household: Household): Household => JSON.parse(JSON.stringify(household,
  (key, value) => key === 'avatarUrl' && typeof value === 'string' && value.startsWith('data:') ? undefined : value));

const warmHomeDashboard = (id: string) => { void fetchHomeDashboard(id, 30_000).catch(() => {}); };

export const HouseholdProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [selection, setSelection] = useState<{ userId: string; household: Household | null } | null>(null);
  const [hydratedFor, setHydratedFor] = useState<string | null>(null);
  const userId = user?._id;
  const ownerRef = useRef(userId);
  ownerRef.current = userId;
  const selectionGen = useRef(0);
  const diskGeneration = useRef(selectedHouseholdGeneration());
  const persist = useCallback((household: Household | null) => {
    const value = household ? JSON.stringify({ ...household, cachedForUserId: ownerRef.current }) : null;
    void storeSelectedHousehold(value, diskGeneration.current);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const gen = ++selectionGen.current;
    diskGeneration.current = selectedHouseholdGeneration();
    if (!userId) {
      setSelection(null);
      setHydratedFor(null);
      return;
    }
    const hydrate = async () => {
      const raw = await readSelectedHousehold();
      if (cancelled || gen !== selectionGen.current) return;
      let household: Household | null = null;
      try {
        const stored = raw ? JSON.parse(raw) : null;
        if (stored?._id && (stored.cachedForUserId === userId ||
            (!stored.cachedForUserId && stored.members?.some((member: { _id: string }) => member._id === userId)))) {
          household = stripInlineAvatars(stored);
        }
      } catch { /* A corrupt selection can be picked again. */ }
      setSelection({ userId, household });
      setHydratedFor(userId);
      if (!household) return;
      persist(household);
      warmHomeDashboard(household._id);
      try {
        const fresh = await householdsApi.getHousehold(household._id);
        if (cancelled || gen !== selectionGen.current) return;
        const safe = stripInlineAvatars(fresh);
        setSelection({ userId, household: safe });
        persist(safe);
      } catch (error: any) {
        if (cancelled || gen !== selectionGen.current) return;
        if ([403, 404].includes(error?.response?.status)) {
          setSelection({ userId, household: null });
          persist(null);
        }
      }
    };
    void hydrate();
    return () => { cancelled = true; };
  }, [userId, persist]);

  const setSelectedHousehold = useCallback((household: Household | null) => {
    const id = ownerRef.current;
    if (!id) return;
    selectionGen.current += 1;
    const safe = household ? stripInlineAvatars(household) : null;
    setSelection({ userId: id, household: safe });
    setHydratedFor(id);
    persist(safe);
    if (safe) warmHomeDashboard(safe._id);
  }, [persist]);

  const selectedHousehold = selection?.userId === userId ? selection?.household ?? null : null;
  const selectedId = selectedHousehold?._id;
  const selectedRef = useRef(selectedHousehold);
  selectedRef.current = selectedHousehold;

  const refreshHousehold = useCallback(async () => {
    const id = ownerRef.current;
    const current = selectedRef.current;
    if (!id || !current) return;
    const gen = selectionGen.current;
    try {
      const safe = stripInlineAvatars(await householdsApi.getHousehold(current._id));
      // A choice or edit made meanwhile wins.
      if (gen !== selectionGen.current || id !== ownerRef.current) return;
      if (JSON.stringify(safe) === JSON.stringify(selectedRef.current)) return;
      setSelection({ userId: id, household: safe });
      persist(safe);
    } catch { /* Offline keeps what is saved; a lost membership is handled by the screens' own requests. */ }
  }, [persist]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void refreshHousehold(); });
    return () => sub.remove();
  }, [refreshHousehold]);

  // Every change drops the saved dashboard. Fetch it again right away so Home, and the
  // next launch, open on current numbers instead of a skeleton.
  useEffect(() => {
    if (!selectedId) return;
    const key = homeDashboardKey(selectedId);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = subscribe(key, () => {
      if (getCached(key) !== undefined) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => warmHomeDashboard(selectedId), REWARM_DELAY_MS);
    });
    return () => { unsubscribe(); if (timer) clearTimeout(timer); };
  }, [selectedId]);

  const isHydrating = !!userId && hydratedFor !== userId;
  const value = useMemo(() => ({ selectedHousehold, setSelectedHousehold, refreshHousehold, isHydrating }), [selectedHousehold, setSelectedHousehold, refreshHousehold, isHydrating]);
  return <HouseholdContext.Provider value={value}>{children}</HouseholdContext.Provider>;
};

export const useHousehold = () => {
  const context = useContext(HouseholdContext);
  if (!context) throw new Error('useHousehold must be used within HouseholdProvider');
  return context;
};
