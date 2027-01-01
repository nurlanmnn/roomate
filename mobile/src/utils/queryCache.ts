import AsyncStorage from '@react-native-async-storage/async-storage';

type Listener = () => void;

const cache = new Map<string, unknown>();
const cachedAt = new Map<string, number>();
const inflight = new Map<string, Promise<unknown>>();
const listeners = new Map<string, Set<Listener>>();

const DISK_KEY = 'query_cache_v1';
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
type DiskEntry = { data: unknown; savedAt: number };
let diskEntries: Record<string, DiskEntry> = {};
let scope: string | null = null;
let generation = 0;
let writeTimer: ReturnType<typeof setTimeout> | undefined;
let diskQueue: Promise<unknown> = Promise.resolve();
const MAX_DISK_ENTRIES = 30;
const allowed = (key: string) => /^(home:(dashboard|chores):[^:]+|expenses:[^:]+:(page0|summary|person:[^:]+)|shopping:overview:[^:]+|calendar:[^:]+:.+|households:list|settlements:[^:]+:history:[^:]+:page0)$/.test(key);
const safeEntry = (entry: DiskEntry) => {
  const json = JSON.stringify(entry);
  // Count UTF-8 bytes conservatively without depending on a native TextEncoder.
  return !json.includes('data:image') && encodeURIComponent(json).replace(/%[A-F\d]{2}/gi, 'x').length <= 250 * 1024;
};
const scheduleWrite = () => {
  if (!scope) return;
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    writeTimer = undefined;
    const json = JSON.stringify({ version: 1, userId: scope, entries: diskEntries });
    diskQueue = diskQueue.then(() => AsyncStorage.setItem(DISK_KEY, json)).catch(() => {});
  }, 400);
};
const persistEntry = (key: string, data: unknown) => {
  if (!scope || !allowed(key)) return;
  const entry = { data, savedAt: Date.now() };
  try {
    if (safeEntry(entry)) diskEntries[key] = entry;
    else delete diskEntries[key];
  } catch { delete diskEntries[key]; }
  // Every calendar week viewed adds an entry; keep only the most recent ones.
  Object.keys(diskEntries)
    .sort((a, b) => diskEntries[b].savedAt - diskEntries[a].savedAt)
    .slice(MAX_DISK_ENTRIES)
    .forEach((old) => { delete diskEntries[old]; });
  scheduleWrite();
};

export const hydrateCache = async (userId: string): Promise<void> => {
  const gen = ++generation;
  cache.clear();
  cachedAt.clear();
  inflight.clear();
  if (writeTimer) clearTimeout(writeTimer);
  scope = userId;
  diskEntries = {};
  await diskQueue;
  const raw = await AsyncStorage.getItem(DISK_KEY).catch(() => null);
  if (gen !== generation || !raw) return;
  try {
    const stored = JSON.parse(raw);
    if (stored.version !== 1 || stored.userId !== userId) {
      diskQueue = diskQueue.then(() => AsyncStorage.removeItem(DISK_KEY)).catch(() => {});
      return;
    }
    for (const [key, value] of Object.entries(stored.entries || {})) {
      const entry = value as DiskEntry;
      if (allowed(key) && Number.isFinite(entry.savedAt) && Date.now() - entry.savedAt < MAX_AGE_MS && safeEntry(entry)) {
        diskEntries[key] = entry;
        cache.set(key, entry.data);
        // Restored snapshots paint immediately but always revalidate.
      }
    }
  } catch { /* Corrupt snapshots are disposable. */ }
};

/**
 * Default freshness window for focus-driven reads. When a screen re-runs its
 * loader on tab focus we only want to hit the network if the cached snapshot is
 * older than this — otherwise switching tabs back and forth fires a redundant
 * request every time. 30s is short enough that real changes still show up
 * quickly (mutations also invalidate the key explicitly).
 */
export const DEFAULT_STALE_TIME_MS = 30_000;

/** Read the last-seen value for a key (sync). Returns `undefined` if we've
 *  never fetched it or it was invalidated. */
export const getCached = <T,>(key: string): T | undefined => {
  return cache.get(key) as T | undefined;
};

export const getCachedAt = (key: string): number | undefined => cachedAt.get(key);

export const setCached = <T,>(key: string, data: T): void => {
  cache.set(key, data);
  persistEntry(key, data);
  cachedAt.set(key, Date.now());
  listeners.get(key)?.forEach((fn) => {
    try {
      fn();
    } catch (e) {
      if (__DEV__) console.warn('[queryCache] listener threw:', e);
    }
  });
};

/**
 * Patch a cached value in place and notify subscribers. Skips if the key has
 * never been cached (we don't want to synthesise a snapshot from nothing — if
 * we did, a subscriber could paint partial data that was never produced by a
 * real fetch). Return `undefined` from the updater to drop the entry.
 *
 * Pass `opts.markStale` when the patch can't recompute everything in the
 * snapshot (e.g. server-derived balances): subscribers still see the patch
 * immediately, but the entry no longer counts as fresh, so the next
 * `dedupedFetch` with a `staleTime` goes to the network instead of serving it.
 */
export const updateCached = <T,>(
  key: string,
  updater: (prev: T) => T | undefined,
  opts?: { markStale?: boolean }
): void => {
  // A read that started before this change would bring the old value back.
  inflight.delete(key);
  if (!cache.has(key)) return;
  const prev = cache.get(key) as T;
  const next = updater(prev);
  if (next === undefined) {
    cache.delete(key);
    cachedAt.delete(key);
  } else {
    cache.set(key, next);
    if (opts?.markStale) {
      cachedAt.delete(key);
    } else {
      cachedAt.set(key, Date.now());
    }
  }
  if (next === undefined) {
    delete diskEntries[key];
    scheduleWrite();
  } else persistEntry(key, next);
  listeners.get(key)?.forEach((fn) => {
    try {
      fn();
    } catch (e) {
      if (__DEV__) console.warn('[queryCache] listener threw:', e);
    }
  });
};

/** Remove any keys that start with the given prefix (plus exact matches).
 *  Used by mutations: e.g. after deleting an expense, invalidate any key
 *  starting with `expenses:<householdId>` to force the next reader to refetch. */
export const invalidateCache = (prefix: string): void => {
  for (const k of Array.from(cache.keys())) {
    if (k === prefix || k.startsWith(prefix)) {
      cache.delete(k);
      cachedAt.delete(k);
      listeners.get(k)?.forEach((fn) => fn());
    }
  }
  for (const key of Object.keys(diskEntries)) {
    if (key.startsWith(prefix)) delete diskEntries[key];
  }
  scheduleWrite();
  // Drop in-flight fetches for invalidated keys so stale responses can't repopulate cache.
  for (const k of Array.from(inflight.keys())) {
    if (k === prefix || k.startsWith(prefix)) {
      inflight.delete(k);
      listeners.get(k)?.forEach((fn) => fn());
    }
  }
};

export const clearAllCache = (): void => {
  generation += 1;
  scope = null;
  diskEntries = {};
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = undefined;
  inflight.clear();
  diskQueue = diskQueue.then(() => AsyncStorage.removeItem(DISK_KEY)).catch(() => {});
  cache.clear();
  cachedAt.clear();
  // Intentionally don't clear listeners — components will re-subscribe.
};

/** Returns true when `key` has a cached value newer than `staleMs`. */
export const isFresh = (key: string, staleMs: number): boolean => {
  if (staleMs <= 0 || !cache.has(key)) return false;
  const at = cachedAt.get(key);
  return at !== undefined && Date.now() - at < staleMs;
};

/**
 * Run `fetcher` but collapse concurrent calls with the same key into one
 * shared promise, and on success store the result in the cache.
 *
 * Pass `opts.staleTime` to skip the network entirely when a cached value is
 * still fresh (used by focus effects so re-entering a tab doesn't refetch).
 * Omitting it preserves the original always-refetch behaviour.
 */
export const dedupedFetch = async <T,>(
  key: string,
  fetcher: () => Promise<T>,
  opts?: { staleTime?: number }
): Promise<T> => {
  const existing = inflight.get(key);
  if (existing) return existing as Promise<T>;

  if (opts?.staleTime && isFresh(key, opts.staleTime)) {
    return cache.get(key) as T;
  }

  const gen = generation;
  const p = Promise.resolve().then(async () => {
    try {
      const data = await fetcher();
      if (gen !== generation) return data;
      if (inflight.get(key) === p) setCached(key, data);
      // Overtaken by a change made meanwhile: hand back the newer value instead.
      else if (cache.has(key)) return cache.get(key) as T;
      return data;
    } finally {
      if (inflight.get(key) === p) inflight.delete(key);
    }
  });

  inflight.set(key, p);
  return p;
};

/** Fire-and-forget warm-up. Used by prefetch call sites. */
export const prefetch = <T,>(key: string, fetcher: () => Promise<T>): void => {
  if (inflight.has(key)) return;
  dedupedFetch(key, fetcher).catch(() => {
    /* swallow — a prefetch failure shouldn't surface to the user */
  });
};

/** Subscribe to updates for a key. Returns an unsubscribe function. */
export const subscribe = (key: string, fn: Listener): (() => void) => {
  let set = listeners.get(key);
  if (!set) {
    set = new Set();
    listeners.set(key, set);
  }
  set.add(fn);
  return () => {
    set?.delete(fn);
  };
};
