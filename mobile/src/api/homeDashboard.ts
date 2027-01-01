import { isMissingAggregateRoute } from './homeDashboardFallback';
import { deviceTimeZone } from '../utils/deviceTimeZone';
import { apiClient } from './apiClient';
import { expensesApi, HomeExpenseSummary, PairwiseBalance } from './expensesApi';
import { eventsApi, Event } from './eventsApi';
import { shoppingApi } from './shoppingApi';
import { Settlement } from './settlementsApi';
import { dedupedFetch, getCached, getCachedAt, setCached } from '../utils/queryCache';

export type HomeDashboardSnapshot = {
  homeSummary: HomeExpenseSummary;
  balances: PairwiseBalance[];
  events: Event[];
  shoppingStats: { total: number; pending: number };
  /** Absent when an older server answered through the separate endpoints. */
  settlements?: { items: Settlement[]; total: number };
};

export const homeDashboardKey = (id: string) => `home:dashboard:${id}`;

export const fetchHomeDashboard = async (id: string, staleTime = 0): Promise<HomeDashboardSnapshot> => {
  const key = homeDashboardKey(id);
  const cachedBefore = getCachedAt(key);
  const snapshot = await dedupedFetch(key, async (): Promise<HomeDashboardSnapshot> => {
    try {
      return (await apiClient.instance.get(`/households/${id}/dashboard`, { params: { timeZone: deviceTimeZone() } })).data;
    } catch (error) {
      if (!isMissingAggregateRoute(error)) throw error;
      const [homeSummary, balances, eventsRaw, shoppingStats] = await Promise.all([
        expensesApi.getHomeExpenseSummary(id), expensesApi.getBalances(id),
        eventsApi.getEvents(id, { upcoming: true, limit: 40 }), shoppingApi.getHouseholdItemStats(id),
      ]);
      return { homeSummary, balances, events: Array.isArray(eventsRaw) ? eventsRaw : eventsRaw.items, shoppingStats };
    }
  }, { staleTime });
  // An invalidated or signed-out request must not seed another session's cache.
  // Nor may a reused snapshot overwrite newer data those screens fetched themselves.
  if (getCached(key) === snapshot && getCachedAt(key) !== cachedBefore) {
    setCached(`expenses:${id}:summary`, snapshot.homeSummary);
    if (snapshot.settlements) setCached(`settlements:${id}:history:all:page0`, { settlements: snapshot.settlements.items, total: snapshot.settlements.total });
  }
  return snapshot;
};
