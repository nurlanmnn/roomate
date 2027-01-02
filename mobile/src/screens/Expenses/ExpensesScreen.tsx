import { useFocusEffect } from '@react-navigation/native';
import { format, isThisYear, parseISO, type Locale } from 'date-fns';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  ListRenderItem,
  RefreshControl,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { Expense, expensesApi, HomeExpenseSummary, PairwiseBalance } from '../../api/expensesApi';
import { AppText } from '../../components/AppText';
import { ExpenseCard } from '../../components/ExpenseCard';
import { ExpenseFilters, ExpenseFilters as ExpenseFiltersType } from '../../components/ExpenseFilters';
import { SkeletonCard } from '../../components/LoadingSkeleton';
import { SanctuaryScreenShell } from '../../components/sanctuary/SanctuaryScreenShell';
import { SpendingChart } from '../../components/SpendingChart';
import { Amount } from '../../components/ui/Amount';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadFailed } from '../../components/ui/LoadFailed';
import { Avatar } from '../../components/ui/Avatar';
import { Icon } from '../../components/ui/Icon';
import { ListRow } from '../../components/ui/ListRow';
import { PaidBar } from '../../components/Expenses/PaidBar';
import { PressableScale } from '../../components/ui/PressableScale';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatCurrency } from '../../utils/formatCurrency';
import { Group, SectionHeading } from '../../components/ui/Group';
import {
  EXPENSE_CATEGORIES,
  getCategoryByName,
  getExpenseCategoryLabel
} from '../../constants/expenseCategories';
import { useAuth } from '../../context/AuthContext';
import { useHousehold } from '../../context/HouseholdContext';
import { useLanguage } from '../../context/LanguageContext';
import { display, fontSizes, fontWeights, spacing, TAB_BAR_HEIGHT, useThemeColors } from '../../theme';
import { fetchExpensesFullSnapshot } from '../../utils/balanceHistoryDataCache';
import { getDateFnsLocale, toBcp47Locale } from '../../utils/dateLocales';
import {
  dedupedFetch,
  DEFAULT_STALE_TIME_MS,
  getCached,
  invalidateCache,
  subscribe as subscribeCache,
} from '../../utils/queryCache';
import { useHouseholdCurrency } from '../../utils/useHouseholdCurrency';

/** Smaller first page = faster initial load; more “load more” as you scroll. */
const EXPENSES_PAGE_SIZE = 30;

type ExpenseListRow =
  | { kind: 'groupHeader'; title: string; }
  | { kind: 'expense'; expense: Expense; };

type ExpensesSnapshot = {
  expenses: Expense[];
  total: number;
  balances: PairwiseBalance[];
  mode: boolean; // true === full list, false === paginated first page
};

/** "December"; with the year once it is not this one. Spanish and French months are lowercase in date-fns. */
const monthTitle = (date: Date, locale: Locale) => {
  const text = format(date, isThisYear(date) ? 'LLLL' : 'LLLL yyyy', { locale });
  return text.charAt(0).toUpperCase() + text.slice(1);
};

const screen = StyleSheet.create({
  title: { fontSize: fontSizes.xxl, lineHeight: 48, ...display.heavy, letterSpacing: -0.5, paddingHorizontal: spacing.xl },
  people: { paddingTop: spacing.xs },
  // Lines the clock up with the avatars above it.
  historyIcon: { width: 40, alignItems: 'center' },
  section: { fontSize: 20, lineHeight: 26, ...display.bold, letterSpacing: -0.2 },
  month: { paddingHorizontal: spacing.xl, paddingTop: spacing.xl, paddingBottom: spacing.xxs },
  monthRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: spacing.sm,
    minHeight: 44,
    marginTop: spacing.xl,
    paddingHorizontal: spacing.xl,
  },
  monthTotal: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs },
  note: { fontSize: 15 },
  share: { textAlign: 'right', paddingHorizontal: spacing.xl },
  statusBar: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10 },
});

const expensesKey = (householdId: string, fullMode: boolean) =>
  `expenses:${householdId}:${fullMode ? 'full' : 'page0'}`;

/** All cache keys that depend on household expenses — used on mutations. */
const expensesInvalidatePrefix = (householdId: string) => `expenses:${householdId}`;

type ExpensesViewProps = {
  navigation: any;
  /** The month's own page: insights, search, filters and sorting. Off, it is the Money tab. */
  details?: boolean;
};

const ExpensesView: React.FC<ExpensesViewProps> = ({ navigation, details = false }) => {
  const { selectedHousehold, setSelectedHousehold } = useHousehold();
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const colors = useThemeColors();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: {
          flex: 1,
          backgroundColor: details ? colors.background : colors.canvas,
        },
        scrollView: {
          flex: 1,
        },
        scrollContent: {
          paddingBottom: details ? spacing.xxxl : TAB_BAR_HEIGHT,
        },
        emptyContainer: {
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          padding: spacing.xl,
        },
        emptyText: {
          fontSize: fontSizes.md,
          color: colors.muted,
          textAlign: 'center',
        },
        hintCardInner: {
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: spacing.sm,
          paddingVertical: spacing.md,
        },
        hintText: {
          flex: 1,
          fontSize: fontSizes.sm,
          color: colors.textSecondary,
          lineHeight: 20,
        },
        groupTitle: {
          fontSize: fontSizes.sm,
          fontWeight: fontWeights.semibold,
          color: colors.textSecondary,
          marginTop: spacing.md,
        },
        groupHeaderContainer: {
          paddingHorizontal: spacing.xl,
        },
        expenseListPad: {
          paddingHorizontal: spacing.xl,
          gap: 0,
        },
        listFooter: {
          paddingVertical: spacing.md,
          alignItems: 'center',
        },
        loadMoreButton: {
          minHeight: 44,
          alignItems: 'center',
          paddingVertical: spacing.md,
          paddingHorizontal: spacing.md,
          marginBottom: spacing.sm,
        },
        loadMoreText: {
          fontSize: fontSizes.sm,
          fontWeight: fontWeights.semibold,
          color: colors.primary,
        },
      }),
    [colors, details]
  );
  const insets = useSafeAreaInsets();
  const dateLocale = useMemo(() => getDateFnsLocale(language), [language]);
  const currency = useHouseholdCurrency();
  const initialPage = selectedHousehold ? getCached<ExpensesSnapshot>(expensesKey(selectedHousehold._id, false)) : undefined;
  const [summary, setSummary] = useState<{ householdId: string; data: HomeExpenseSummary; } | null>(() => {
    if (!selectedHousehold) return null;
    const data = getCached<HomeExpenseSummary>(`expenses:${selectedHousehold._id}:summary`);
    return data ? { householdId: selectedHousehold._id, data } : null;
  });
  const [insightRange, setInsightRange] = useState<'week' | 'month' | 'year' | 'all'>('month');
  const summaryRequestRef = useRef(0);
  const loadSummary = useCallback(async (allowStale = false) => {
    if (!selectedHousehold) return;
    const householdId = selectedHousehold._id;
    const requestId = ++summaryRequestRef.current;
    const key = `expenses:${householdId}:summary`;
    const cached = getCached<HomeExpenseSummary>(key);
    if (cached) setSummary({ householdId, data: cached });
    try {
      const data = await dedupedFetch(key, () => expensesApi.getHomeExpenseSummary(householdId), {
        staleTime: allowStale ? DEFAULT_STALE_TIME_MS : 0,
      });
      if (requestId === summaryRequestRef.current) setSummary({ householdId, data });
    } catch (error) {
      if (__DEV__) console.error('Failed to load money summary:', error);
    }
  }, [selectedHousehold?._id]);
  const moneySummary = summary?.householdId === selectedHousehold?._id ? summary?.data : undefined;
  const [expenses, setExpenses] = useState<Expense[]>(() => initialPage?.expenses ?? []);
  const [totalCount, setTotalCount] = useState(() => initialPage?.total ?? 0);
  const [balances, setBalances] = useState<PairwiseBalance[]>(() => initialPage?.balances ?? []);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  /** Balances and lists are only claimed to be empty once they have really been read. */
  const [loadedHouseholdId, setLoadedHouseholdId] = useState(initialPage ? selectedHousehold?._id : undefined);
  const hasLoaded = !!selectedHousehold && loadedHouseholdId === selectedHousehold._id;
  const [loadFailed, setLoadFailed] = useState(false);
  const [filters, setFilters] = useState<ExpenseFiltersType>({
    search: '',
    sortBy: 'newest',
    groupBy: 'none',
  });
  /**
   * Client-side cap when filters/search/sort/group are active. We fetch the
   * full list from the server so the filter searches everything, but only
   * render this many matches at a time — tapping "Load more" reveals the next
   * page of matches.
   */
  const [filteredVisibleCount, setFilteredVisibleCount] = useState(EXPENSES_PAGE_SIZE);
  const listRef = useRef<FlatList>(null);
  const scrollYRef = useRef(0);
  /** Where the filterable list starts, below the charts. */
  const activityYRef = useRef(0);
  /** Only a pull shows the spinner; loads the app starts itself stay quiet. */
  const [refreshing, setRefreshing] = useState(false);
  /** Mirror of expenses/totalCount so the delete handler can roll back without
   *  taking `expenses` as a dep (which would re-render every memoized row). */
  const expensesRef = useRef<Expense[]>(expenses);
  const totalCountRef = useRef(totalCount);
  /** Latest `loadData` — lets the focus effect call it without adding it as a
   *  dep and re-subscribing on every render. */
  const loadDataRef = useRef<((opts?: { allowStale?: boolean; }) => void) | undefined>(undefined);
  /**
   * Tracks which fetch mode the currently-loaded `expenses` represents so we
   * can show a loading skeleton the moment the mode flips (instead of briefly
   * filtering stale, paginated rows while the full fetch is in flight).
   */
  const lastLoadedModeRef = useRef<boolean | null>(initialPage ? false : null);
  /** Whose rows are on screen, so one household's expenses never stand in for another's. */
  const rowsOwnerRef = useRef(selectedHousehold?._id);
  /**
   * Request-id guard — every `loadData` call bumps this counter and only the
   * newest response is allowed to write to state, so a slow in-flight
   * paginated response can't overwrite a fresh full-list one.
   */
  const loadRequestIdRef = useRef(0);

  /** Full list is required for search/filters/grouping/non-default sort (client-side). */
  const needsFullExpenseList = useMemo(() => {
    const f = filters;
    return (
      Boolean(f.search?.trim()) ||
      f.dateFrom != null ||
      f.dateTo != null ||
      Boolean(f.category) ||
      Boolean(f.personId) ||
      Boolean(f.amountMin) ||
      Boolean(f.amountMax) ||
      f.groupBy !== 'none' ||
      f.sortBy !== 'newest'
    );
  }, [filters]);

  const hasMorePages = !needsFullExpenseList && expenses.length < totalCount;

  /** On focus, kick a background revalidation. When the cache is warm the
   *  UI doesn't flinch; when a CreateExpense save invalidated it, we fetch
   *  fresh data automatically instead of making the user pull-to-refresh. */
  useFocusEffect(
    React.useCallback(() => {
      if (selectedHousehold) {
        loadDataRef.current?.({ allowStale: true });
      }
    }, [selectedHousehold?._id]) // eslint-disable-line react-hooks/exhaustive-deps
  );

  const loadData = useCallback(async (opts?: { allowStale?: boolean; }) => {
    if (!selectedHousehold) return;

    void loadSummary(Boolean(opts?.allowStale));
    const requestId = ++loadRequestIdRef.current;
    const fetchMode = needsFullExpenseList;
    const key = expensesKey(selectedHousehold._id, fetchMode);

    if (rowsOwnerRef.current !== selectedHousehold._id) {
      rowsOwnerRef.current = selectedHousehold._id;
      lastLoadedModeRef.current = null;
      const cached = getCached<ExpensesSnapshot>(key);
      expensesRef.current = cached?.expenses ?? [];
      totalCountRef.current = cached?.total ?? 0;
      setExpenses(expensesRef.current);
      setTotalCount(totalCountRef.current);
      setBalances(cached?.balances ?? []);
    }

    // Mode flipped (paginated ↔ full) → try the cache for the new mode first
    // so we paint the list instantly instead of a blank skeleton flash.
    if (lastLoadedModeRef.current !== null && lastLoadedModeRef.current !== fetchMode) {
      const cached = getCached<ExpensesSnapshot>(key);
      if (cached) {
        setExpenses(cached.expenses);
        setTotalCount(cached.total);
        setBalances(cached.balances);
      }
      // Otherwise the rows already here stay until the new ones arrive, rather than blinking out.
    }

    // Focus revalidations with a snapshot already on screen run silently —
    // including when the snapshot is stale (e.g. CreateExpense patched it and
    // marked it stale so balances refetch), so the list doesn't flinch.
    const skipSpinner =
      Boolean(getCached<ExpensesSnapshot>(key)) && Boolean(opts?.allowStale);
    if (!skipSpinner) {
      setLoading(true);
    }
    setLoadFailed(false);
    try {
      const snapshot = await dedupedFetch<ExpensesSnapshot>(key, async () => {
        if (fetchMode) {
          return fetchExpensesFullSnapshot(selectedHousehold._id);
        }
        const [expensesRaw, balancesData] = await Promise.all([
          expensesApi.getExpenses(selectedHousehold._id, {
            limit: EXPENSES_PAGE_SIZE,
            skip: 0,
          }),
          expensesApi.getBalances(selectedHousehold._id),
        ]);
        let nextExpenses: Expense[];
        let nextTotal: number;
        if (Array.isArray(expensesRaw)) {
          nextExpenses = expensesRaw;
          nextTotal = expensesRaw.length;
        } else {
          nextExpenses = expensesRaw.items;
          nextTotal = expensesRaw.total;
        }
        return {
          expenses: nextExpenses,
          total: nextTotal,
          balances: balancesData,
          mode: fetchMode,
        };
      }, { staleTime: opts?.allowStale ? DEFAULT_STALE_TIME_MS : 0 });

      // Ignore any response that's been superseded by a newer load.
      if (requestId !== loadRequestIdRef.current) return;

      setExpenses(snapshot.expenses);
      setTotalCount(snapshot.total);
      setBalances(snapshot.balances);
      expensesRef.current = snapshot.expenses;
      totalCountRef.current = snapshot.total;
      lastLoadedModeRef.current = fetchMode;
      setLoadedHouseholdId(selectedHousehold._id);
    } catch (error: any) {
      if (__DEV__) console.error('Failed to load expenses:', error);
      if (requestId !== loadRequestIdRef.current) return;
      if (error?.response?.status === 403) {
        setSelectedHousehold(null);
      }
      // Filtering only the first page would pass off a partial answer as the whole one.
      if (fetchMode && lastLoadedModeRef.current === false && expensesRef.current.length < totalCountRef.current) {
        setExpenses([]);
      }
      setLoadFailed(true);
    } finally {
      if (requestId === loadRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, [selectedHousehold, needsFullExpenseList, setSelectedHousehold, loadSummary]);

  const loadMore = useCallback(async () => {
    if (!selectedHousehold || needsFullExpenseList || !hasMorePages || loading || loadingMore) {
      return;
    }
    setLoadingMore(true);
    const requestId = loadRequestIdRef.current;
    try {
      const raw = await expensesApi.getExpenses(selectedHousehold._id, {
        limit: EXPENSES_PAGE_SIZE,
        skip: expenses.length,
      });
      // The list was reloaded or its filters changed while this page was on its way.
      if (Array.isArray(raw) || requestId !== loadRequestIdRef.current) return;
      const { items, total } = raw;
      setExpenses((prev) => {
        const seen = new Set(prev.map((e) => e._id));
        const next = [...prev, ...items.filter((e) => !seen.has(e._id))];
        expensesRef.current = next;
        return next;
      });
      setTotalCount(total);
      totalCountRef.current = total;
    } catch (error: any) {
      if (__DEV__) console.error('Failed to load more expenses:', error);
    } finally {
      setLoadingMore(false);
    }
  }, [
    selectedHousehold,
    needsFullExpenseList,
    hasMorePages,
    loading,
    loadingMore,
    expenses.length,
  ]);

  useEffect(() => {
    loadDataRef.current = loadData;
  }, [loadData]);

  useEffect(() => {
    if (!selectedHousehold) return;
    loadData();
  }, [selectedHousehold, needsFullExpenseList, loadData]);

  /**
   * Keep the list in sync with the shared query cache. Other screens (the
   * Create/Edit expense screen, specifically) patch the cached snapshot the
   * moment their API call returns — subscribing here makes that patch visible
   * instantly when the user navigates back, without waiting for the focus
   * refetch to round-trip. We intentionally don't pull balances from the
   * patched snapshot (they need server recomputation); the focus-refetch
   * reconciles them shortly after.
   */
  useEffect(() => {
    if (!selectedHousehold) return;
    const key = expensesKey(selectedHousehold._id, needsFullExpenseList);
    const sync = () => {
      const snapshot = getCached<ExpensesSnapshot>(key);
      if (!snapshot) return;
      setExpenses(snapshot.expenses);
      setTotalCount(snapshot.total);
      expensesRef.current = snapshot.expenses;
      totalCountRef.current = snapshot.total;
    };
    return subscribeCache(key, sync);
  }, [selectedHousehold?._id, needsFullExpenseList]);

  // Any filter / sort / group change → restart the client-side pager. Someone further down the
  // list goes back to its first match; the charts above it are not what they asked for.
  useEffect(() => {
    setFilteredVisibleCount(EXPENSES_PAGE_SIZE);
    if (scrollYRef.current > activityYRef.current) {
      listRef.current?.scrollToOffset({ offset: activityYRef.current, animated: false });
    }
  }, [filters]);

  const getUserName = (userId: string): string => {
    if (!selectedHousehold) return t('common.someone');
    const member = selectedHousehold.members.find((m) => m._id === userId);
    return member?.name || t('common.someone');
  };

  const getUserAvatar = (userId: string): string | undefined => {
    if (!selectedHousehold) return undefined;
    return selectedHousehold.members.find((m) => m._id === userId)?.avatarUrl;
  };

  // Stable handler references are important — they're passed into the
  // memoized ExpenseCard; a new identity on every render would defeat the memo
  // and re-render every row on each filter keystroke.
  const handleDeleteExpense = useCallback(
    async (expenseId: string) => {
      if (!selectedHousehold) return;

      // Snapshot state via refs — using `expenses`/`totalCount` as deps would
      // change this callback's identity on every list update and defeat
      // React.memo on each ExpenseCard row.
      const prevExpenses = expensesRef.current;
      const prevTotal = totalCountRef.current;
      const index = prevExpenses.findIndex((e) => e._id === expenseId);
      const removed = prevExpenses[index];

      const nextExpenses = prevExpenses.filter((e) => e._id !== expenseId);
      expensesRef.current = nextExpenses;
      totalCountRef.current = Math.max(0, prevTotal - 1);
      setExpenses(nextExpenses);
      setTotalCount(totalCountRef.current);

      try {
        await expensesApi.deleteExpense(expenseId);
        // Balances + home summary depend on this expense — drop any cached
        // snapshots so the next read refetches. loadData() kicks off a fresh
        // fetch in the background; the UI is already correct thanks to the
        // optimistic removal above.
        invalidateCache(expensesInvalidatePrefix(selectedHousehold._id));
        invalidateCache(`home:dashboard:${selectedHousehold._id}`);
        invalidateCache(`settle-up:${selectedHousehold._id}`);
        invalidateCache(`household:${selectedHousehold._id}:transaction-count`);
        loadData();
      } catch (error: any) {
        // Put back only this one; others may have been deleted or added since.
        const current = expensesRef.current;
        if (removed && !current.some((e) => e._id === expenseId)) {
          expensesRef.current = [...current.slice(0, index), removed, ...current.slice(index)];
          totalCountRef.current += 1;
          setExpenses(expensesRef.current);
          setTotalCount(totalCountRef.current);
        }
        Alert.alert(
          t('common.error'),
          error.response?.data?.error || t('alerts.somethingWentWrong')
        );
      }
    },
    [selectedHousehold, loadData, t]
  );

  const handleEditExpense = useCallback(
    (expense: Expense) => {
      navigation.navigate('CreateExpense', { expense, mode: 'edit' }, { pop: true });
    },
    [navigation]
  );

  const handleQuickSettle = useCallback(() => {
    navigation.navigate('SettleUp', undefined, { pop: true });
  }, [navigation]);

  const getExpenseCategoryId = (category?: string): string | undefined => {
    if (!category) return undefined;
    if (EXPENSE_CATEGORIES.some((c) => c.id === category)) return category;
    return getCategoryByName(category)?.id;
  };

  const getExpenseCategoryName = (category?: string): string | undefined => {
    if (!category) return undefined;
    return getExpenseCategoryLabel(t, category);
  };

  const filteredAndSortedExpenses = useMemo(() => {
    let filtered = [...expenses];

    const searchLower = filters.search.trim().toLowerCase();
    if (searchLower) {
      filtered = filtered.filter((e) => {
        const description = (e.description || '').toLowerCase();
        const category = (e.category || '').toLowerCase();
        return description.includes(searchLower) || category.includes(searchLower);
      });
    }

    if (filters.dateFrom) {
      // The whole chosen day counts, whatever time the picker was opened at.
      const fromDate = new Date(filters.dateFrom);
      fromDate.setHours(0, 0, 0, 0);
      filtered = filtered.filter((e) => parseISO(e.date) >= fromDate);
    }
    if (filters.dateTo) {
      const toDate = new Date(filters.dateTo);
      toDate.setHours(23, 59, 59, 999);
      filtered = filtered.filter((e) => parseISO(e.date) <= toDate);
    }

    if (filters.category) {
      const desiredCategoryId = filters.category;
      filtered = filtered.filter((e) => getExpenseCategoryId(e.category) === desiredCategoryId);
    }

    if (filters.personId) {
      filtered = filtered.filter((e) => {
        const paidById =
          typeof (e as any).paidBy === 'string'
            ? (e as any).paidBy
            : e.paidBy && typeof e.paidBy === 'object'
              ? e.paidBy._id
              : null;
        const isPayer = paidById === filters.personId;
        const isParticipant =
          Array.isArray(e.participants) && e.participants.some((p) => p._id === filters.personId);
        return isPayer || isParticipant;
      });
    }

    if (filters.amountMin) {
      const min = parseFloat(filters.amountMin);
      if (!isNaN(min)) {
        filtered = filtered.filter((e) => e.totalAmount >= min);
      }
    }
    if (filters.amountMax) {
      const max = parseFloat(filters.amountMax);
      if (!isNaN(max)) {
        filtered = filtered.filter((e) => e.totalAmount <= max);
      }
    }

    filtered.sort((a, b) => {
      switch (filters.sortBy) {
        case 'oldest':
          return parseISO(a.date).getTime() - parseISO(b.date).getTime();
        case 'amount':
          return b.totalAmount - a.totalAmount;
        case 'category':
          return (a.category || '').localeCompare(b.category || '');
        case 'newest':
        default:
          return parseISO(b.date).getTime() - parseISO(a.date).getTime();
      }
    });

    return filtered;
  }, [expenses, filters]);

  /**
   * When filtering/sorting/grouping is active we fetch the full list and then
   * only render `filteredVisibleCount` matches at a time. This keeps the
   * screen fast and matches the "5 at a time" behaviour of the default view.
   */
  const displayedFilteredExpenses = useMemo(() => {
    if (!needsFullExpenseList) return filteredAndSortedExpenses;
    return filteredAndSortedExpenses.slice(0, filteredVisibleCount);
  }, [filteredAndSortedExpenses, needsFullExpenseList, filteredVisibleCount]);

  const groupedExpenses = useMemo(() => {
    if (filters.groupBy === 'none') {
      return { All: displayedFilteredExpenses };
    }

    const groups: Record<string, Expense[]> = {};

    displayedFilteredExpenses.forEach((expense) => {
      let key = 'Other';

      if (filters.groupBy === 'date') {
        const date = parseISO(expense.date);
        key = date.toLocaleDateString(toBcp47Locale(language), {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        });
      } else if (filters.groupBy === 'category') {
        key = getExpenseCategoryName(expense.category) || t('categories.uncategorized');
      } else if (filters.groupBy === 'person') {
        const paidById =
          typeof expense.paidBy === 'string'
            ? expense.paidBy
            : expense.paidBy && typeof expense.paidBy === 'object'
              ? expense.paidBy._id
              : '';
        key = getUserName(paidById);
      }

      if (!groups[key]) {
        groups[key] = [];
      }
      groups[key].push(expense);
    });

    return groups;
  }, [displayedFilteredExpenses, filters.groupBy, language, t]);

  const listRows: ExpenseListRow[] = useMemo(() => {
    if (!details) {
      // The current month is headed by the row above the list; only earlier or later months are named here.
      let month = format(new Date(), 'yyyy-MM');
      return displayedFilteredExpenses.flatMap((expense): ExpenseListRow[] => {
        const date = parseISO(expense.date);
        const next = format(date, 'yyyy-MM');
        const row: ExpenseListRow = { kind: 'expense', expense };
        if (next === month) return [row];
        month = next;
        return [{ kind: 'groupHeader', title: monthTitle(date, dateLocale) }, row];
      });
    }
    if (filters.groupBy === 'none') {
      const rows: ExpenseListRow[] = [];
      let lastDate = '';
      displayedFilteredExpenses.forEach(expense => {
        const title = parseISO(expense.date).toLocaleDateString(toBcp47Locale(language), { year: 'numeric', month: 'long', day: 'numeric' });
        if (title !== lastDate) rows.push({ kind: 'groupHeader', title });
        rows.push({ kind: 'expense', expense });
        lastDate = title;
      });
      return rows;
    }
    const rows: ExpenseListRow[] = [];
    Object.entries(groupedExpenses).forEach(([title, group]) => {
      rows.push({ kind: 'groupHeader', title });
      group.forEach((e) => rows.push({ kind: 'expense', expense: e }));
    });
    return rows;
  }, [displayedFilteredExpenses, groupedExpenses, filters.groupBy, language, details, dateLocale]);

  const memberNames = selectedHousehold?.members.map((m) => ({ id: m._id, name: m.name })) || [];

  const currentUserId = user?._id;

  const renderItem: ListRenderItem<ExpenseListRow> = useCallback(
    ({ item }) => {
      if (item.kind === 'groupHeader') {
        if (!details) {
          return <AppText accessibilityRole="header" style={[screen.section, screen.month, { color: colors.text }]}>{item.title}</AppText>;
        }
        return (
          <View style={styles.groupHeaderContainer}>
            <AppText style={styles.groupTitle}>{item.title}</AppText>
          </View>
        );
      }
      const expense = item.expense;
      const creatorId =
        (expense as any).createdBy && typeof (expense as any).createdBy === 'object'
          ? (expense as any).createdBy?._id
          : (expense as any).createdBy;
      const canEdit =
        !!currentUserId &&
        ((creatorId && creatorId === currentUserId) ||
          (!creatorId && (expense as any).paidBy?._id === currentUserId));
      return (
        <ExpenseCard
          plain={!details}
          expense={expense}
          onDelete={handleDeleteExpense}
          onQuickSettle={handleQuickSettle}
          canDelete={canEdit}
          canEdit={canEdit}
          onEdit={handleEditExpense}
        />
      );
    },
    [
      currentUserId,
      colors,
      details,
      handleDeleteExpense,
      handleQuickSettle,
      handleEditExpense,
      styles.groupTitle,
      styles.groupHeaderContainer,
    ]
  );

  const keyExtractor = useCallback(
    (item: ExpenseListRow, index: number) =>
      item.kind === 'groupHeader' ? `h-${item.title}-${index}` : `e-${item.expense._id}`,
    []
  );

  if (!selectedHousehold) {
    return (
      <SanctuaryScreenShell edges={[]} innerStyle={styles.container}>
        <View style={styles.emptyContainer}>
          <AppText style={styles.emptyText}>{t('home.pleaseSelectHousehold')}</AppText>
        </View>
      </SanctuaryScreenShell>
    );
  }

  const showCategoryHint = expenses.length > 0 && expenses.some((e) => !e.category);
  const hasMoreFilteredMatches =
    needsFullExpenseList && filteredAndSortedExpenses.length > displayedFilteredExpenses.length;
  const insights = (
    <>
      {moneySummary ? (
        <SpendingChart
          byCategory={moneySummary.categoryTotals[insightRange]}
          monthlyTrend={moneySummary.insights.monthlyTrend}
          predictions={moneySummary.insights.predictions}
          selectedRange={insightRange}
          onChangeRange={setInsightRange}
        />
      ) : (
        <View style={{ padding: spacing.lg }}><AppText style={{ color: colors.textSecondary }}>{t('spendingChart.noSpendingData')}</AppText></View>
      )}
    </>
  );

  const mine = balances.filter((b) => b.amount >= 0.005 && (b.fromUserId === user?._id || b.toUserId === user?._id));
  const settledMembers = selectedHousehold.members.filter(
    (m) => m._id !== user?._id && !mine.some((b) => b.fromUserId === m._id || b.toUserId === m._id)
  );
  const openPerson = (userId: string) => navigation.navigate('Person', { userId, balances }, { pop: true });
  // A household with no expenses has nothing to settle or total.
  const nothingYet = hasLoaded && expenses.length === 0 && mine.length === 0;
  const moneyHeader = (
    <View style={{ paddingTop: insets.top + spacing.xs }}>
      <AppText accessibilityRole="header" style={[screen.title, { color: colors.text }]} maxFontSizeMultiplier={1.3}>{t('tabs.money')}</AppText>
      {hasLoaded ? (
        <View style={screen.people}>
          {[...mine].sort((a, b) => b.amount - a.amount).map((b) => {
            const owedToMe = b.toUserId === user?._id;
            const otherId = owedToMe ? b.fromUserId : b.toUserId;
            const name = getUserName(otherId);
            const since = b.sinceDate
              ? t('home.sinceDate', {
                  date: parseISO(b.sinceDate).toLocaleDateString(toBcp47Locale(language), {
                    day: 'numeric', month: 'short', ...(isThisYear(parseISO(b.sinceDate)) ? {} : { year: 'numeric' }),
                  }),
                })
              : undefined;
            return (
              <ListRow
                key={otherId}
                leading={<Avatar userId={otherId} name={name} uri={getUserAvatar(otherId)} size={40} />}
                title={t(owedToMe ? 'home.owesYouPerson' : 'home.youOwePerson', { name })}
                subtitle={since}
                trailing={<Amount value={b.amount} currency={currency} size={17} weight="semibold" color={owedToMe ? colors.owed : colors.owe} fit style={{ maxWidth: '45%' }} />}
                chevron
                separator
                onPress={() => openPerson(otherId)}
                accessibilityLabel={t(owedToMe ? 'home.owesYouLine' : 'home.youOweLine', { name, amount: formatCurrency(b.amount, currency) })}
              />
            );
          })}
          {settledMembers.map((m) => (
            <ListRow
              key={m._id}
              leading={<Avatar userId={m._id} name={m.name} uri={m.avatarUrl} size={40} resting />}
              title={m.name}
              value={t('home.settledShort')}
              chevron
              onPress={() => openPerson(m._id)}
            />
          ))}
        </View>
      ) : null}
      {nothingYet ? null : (
        <>
      <ListRow
        leading={<View style={screen.historyIcon}><Icon name="clock" color={colors.textSecondary} /></View>}
        title={t('expenses.settlementHistory')}
        chevron
        separator={false}
        onPress={() => navigation.navigate('SettlementHistory', undefined, { pop: true })}
      />
      <PressableScale
        onPress={() => navigation.navigate('ExpenseDetails', undefined, { pop: true })}
        accessibilityRole="button"
        accessibilityHint={t('home.spendingInsights')}
        style={({ pressed }) => [screen.monthRow, pressed && { opacity: 0.6 }]}
      >
        <AppText style={[screen.section, { color: colors.text }]}>{monthTitle(new Date(), dateLocale)}</AppText>
        <View style={screen.monthTotal}>
          <AppText style={[screen.note, { color: colors.textSecondary }]}>
            {moneySummary ? t('home.monthTogether', { amount: formatCurrency(moneySummary.calendarMonthTotal, currency) }) : '—'}
          </AppText>
          <Icon name="chevron-right" size={16} color={colors.textSecondary} />
        </View>
      </PressableScale>
      <PaidBar paid={moneySummary?.calendarMonthPaid} nameOf={getUserName} currency={currency} />
        </>
      )}
      {expenses.length > 0 ? (
        <AppText style={[screen.note, screen.share, { color: colors.textSecondary }]}>{t('home.yourShare')}</AppText>
      ) : null}
    </View>
  );

  const listHeader = !details ? moneyHeader : (
    <>
      {insights}
      {showCategoryHint && (
        <View style={{ paddingHorizontal: spacing.xl, marginTop: spacing.md }}>
          <Group style={{ marginHorizontal: 0 }}>
            <View style={styles.hintCardInner}>
              <Icon name="info" size={22} color={colors.primary} />
              <AppText style={styles.hintText}>{t('expenses.categoryHintBanner')}</AppText>
            </View>
          </Group>
        </View>
      )}

      <View onLayout={(e) => { activityYRef.current = e.nativeEvent.layout.y; }}>
        <SectionHeading title={t('expenses.sectionList')} />
      </View>

      <View style={{ marginHorizontal: spacing.xl, marginBottom: spacing.sm }}>
        <ExpenseFilters
          filters={filters}
          onFiltersChange={setFilters}
          memberNames={memberNames}
          embedded
        />
      </View>
    </>
  );

  const listEmpty = loading && filteredAndSortedExpenses.length === 0 && (
    <View style={styles.expenseListPad}>
      {[1, 2, 3].map((i) => (
        <SkeletonCard key={i} lines={3} showAvatar={true} />
      ))}
    </View>
  );

  const hasAnyExpenses = needsFullExpenseList ? expenses.length > 0 : totalCount > 0;
  const listEmptyNoData =
    !loading && loadFailed && expenses.length === 0 ? (
      <LoadFailed onRetry={() => { void loadData(); }} />
    ) : !loading && hasLoaded && filteredAndSortedExpenses.length === 0 ? (
      <View style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.xl }}>
        <EmptyState
          icon="receipt"
          title={hasAnyExpenses ? t('common.noResults') : t('expenses.noExpenses')}
          message={
            hasAnyExpenses ? t('expenses.adjustFiltersHint') : t('expenses.noExpensesDescription')
          }
          variant="minimal"
          actionLabel={hasAnyExpenses ? undefined : t('expenses.addExpense')}
          onAction={hasAnyExpenses ? undefined : () => navigation.navigate('CreateExpense', undefined, { pop: true })}
        />
      </View>
    ) : null;

  return (
    <SanctuaryScreenShell edges={[]} innerStyle={styles.container}>
        {/* Keeps the clock legible while the list scrolls under it. */}
        {details ? null : <View pointerEvents="none" style={[screen.statusBar, { height: insets.top, backgroundColor: colors.canvas }]} />}
        <FlatList
          ref={listRef}
          data={listRows}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={
            <>
              {listEmpty}
              {listEmptyNoData}
            </>
          }
          ListFooterComponent={
            <>
              {hasMorePages && !needsFullExpenseList ? (
                loadingMore ? (
                  <View style={styles.listFooter}>
                    <ActivityIndicator color={colors.primary} />
                  </View>
                ) : (
                  <TouchableOpacity
                    style={styles.loadMoreButton}
                    onPress={loadMore}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel={t('common.loadMore')}
                  >
                    <AppText style={styles.loadMoreText}>
                      {t('common.loadMore')} ({expenses.length}/{totalCount})
                    </AppText>
                  </TouchableOpacity>
                )
              ) : hasMoreFilteredMatches ? (
                <TouchableOpacity
                  style={styles.loadMoreButton}
                  onPress={() =>
                    setFilteredVisibleCount((c) => c + EXPENSES_PAGE_SIZE)
                  }
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel={t('common.loadMore')}
                >
                  <AppText style={styles.loadMoreText}>
                    {t('common.loadMore')} ({displayedFilteredExpenses.length}/
                    {filteredAndSortedExpenses.length})
                  </AppText>
                </TouchableOpacity>
              ) : null}
            </>
          }
          contentContainerStyle={styles.scrollContent}
          style={styles.scrollView}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => {
            setRefreshing(true);
            void loadData().finally(() => setRefreshing(false));
          }} />}
          onScroll={(e) => { scrollYRef.current = e.nativeEvent.contentOffset.y; }}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          removeClippedSubviews
          initialNumToRender={10}
          maxToRenderPerBatch={8}
          windowSize={10}
          keyboardShouldPersistTaps="handled"
        />
    </SanctuaryScreenShell>
  );
};

/** The Money tab: who owes whom, one Settle up button, and what was spent. */
export const ExpensesScreen: React.FC<{ navigation: any; }> = ({ navigation }) => <ExpensesView navigation={navigation} />;

/** Opened from the month on the Money tab. */
export const ExpenseDetailsScreen: React.FC<{ navigation: any; }> = ({ navigation }) => <ExpensesView navigation={navigation} details />;
