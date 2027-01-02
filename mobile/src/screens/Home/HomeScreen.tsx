import type { ScrollViewInstance } from 'react-native';
import { fetchHomeDashboard, homeDashboardKey, HomeDashboardSnapshot } from '../../api/homeDashboard';
import React, { useEffect, useState, useRef, useMemo } from 'react';
import { Alert, View, StyleSheet, ScrollView, RefreshControl, useWindowDimensions } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/ui/Icon';
import { PressableScale } from '../../components/ui/PressableScale';
import { useHousehold } from '../../context/HouseholdContext';
import { useAuth } from '../../context/AuthContext';
import { useInvite } from '../../hooks/useInvite';
import { useLanguage } from '../../context/LanguageContext';
import { Event } from '../../api/eventsApi';
import type { Household } from '../../api/householdsApi';
import { PairwiseBalance, HomeExpenseSummary } from '../../api/expensesApi';
import { choresApi, ChoreRotation } from '../../api/choresApi';
import { PrimaryButton } from '../../components/PrimaryButton';
import { HeaderIconButton } from '../../components/ui/ScreenHeader';
import { Circles, circlesHeight } from '../../components/Home/Circles';
import { CreateHouseholdSheet } from '../../components/Household/CreateHouseholdSheet';
import { HouseholdSheet } from '../../components/Household/HouseholdSheet';
import { CheckCircle, ListRow, RowIcon } from '../../components/ui/ListRow';
import { circleLayout, CirclePerson } from '../../utils/circleLayout';
import { useChoreCompletion } from '../../hooks/useChoreCompletion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Amount } from '../../components/ui/Amount';
import { Avatar } from '../../components/ui/Avatar';
import { LoadingSkeleton } from '../../components/LoadingSkeleton';
import { formatCurrency } from '../../utils/formatCurrency';
import { getChoreAssigneeAt, isPeriodCompleted } from '../../utils/choreSchedule';
import { getDateFnsLocale, toBcp47Locale, shortDatePattern } from '../../utils/dateLocales';
import { useHouseholdCurrency } from '../../utils/useHouseholdCurrency';
import { display, useThemeColors, fontSizes, fontWeights, spacing, radii, TAB_BAR_HEIGHT, DISPLAY_MAX_FONT_SCALE } from '../../theme';
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { getCached, dedupedFetch, DEFAULT_STALE_TIME_MS } from '../../utils/queryCache';

/** A snapshot restored from disk can hold events that have since passed. */
const upcomingOnly = (events: Event[]): Event[] => events.filter((e) => new Date(e.date) >= new Date());

const HOME_EVENTS_SHOWN = 1;

export const HomeScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { selectedHousehold, setSelectedHousehold, refreshHousehold } = useHousehold();
  const { user } = useAuth();
  const { width, height: windowHeight } = useWindowDimensions();
  const pictureHeight = circlesHeight(windowHeight);
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const { t, language } = useLanguage();
  const dateLocale = React.useMemo(() => getDateFnsLocale(language), [language]);
  const currency = useHouseholdCurrency();
  const householdId = selectedHousehold?._id;
  const initialSnapshot = householdId ? getCached<HomeDashboardSnapshot>(homeDashboardKey(householdId)) : undefined;
  const [events, setEvents] = useState<Event[]>(() => upcomingOnly(initialSnapshot?.events ?? []));
  const [balances, setBalances] = useState<PairwiseBalance[]>(() => initialSnapshot?.balances ?? []);
  const [homeSummary, setHomeSummary] = useState<HomeExpenseSummary | null>(() => initialSnapshot?.homeSummary ?? null);
  const [shoppingStats, setShoppingStats] = useState(() => initialSnapshot?.shoppingStats ?? { total: 0, pending: 0 });
  const [chores, setChores] = useState<ChoreRotation[]>(() =>
    (householdId ? getCached<ChoreRotation[]>(`home:chores:${householdId}`) : undefined) ?? []);
  const [tickedChores, setTickedChores] = useState<ReadonlySet<string>>(new Set());
  const { handleToggleChoreComplete } = useChoreCompletion({ selectedHousehold, user, setChores, t, cacheKeyPrefix: 'chores' });
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(!initialSnapshot);
  const [loadError, setLoadError] = useState(false);
  /** True only after a successful home fetch: avoids showing "setup" when the API failed and state stayed empty. */
  const [dashboardLoadOk, setDashboardLoadOk] = useState(!!initialSnapshot);
  const [householdOpen, setHouseholdOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  // Tapped together with something that opens a page, the sheet can't appear; without this it would stay stuck.
  useFocusEffect(React.useCallback(() => () => setHouseholdOpen(false), []));
  const scrollRef = useRef<ScrollViewInstance>(null);
  /** Only the latest home fetch may commit. */
  const loadGenRef = useRef(0);
  const prevHouseholdIdRef = useRef<string | undefined>(undefined);

  // Drop stale dashboard data when switching households; invalidate any in-flight fetch.
  useEffect(() => {
    const hid = selectedHousehold?._id;
    if (!hid) {
      prevHouseholdIdRef.current = undefined;
      return;
    }
    if (prevHouseholdIdRef.current !== hid) {
      prevHouseholdIdRef.current = hid;
      loadGenRef.current += 1;

      // Hydrate synchronously from the SWR cache so a returning user sees the
      // last-seen dashboard immediately; the background fetch below will
      // refresh it. Only fall back to skeleton when we truly have nothing.
      const snapshot = getCached<HomeDashboardSnapshot>(homeDashboardKey(hid));
      if (snapshot) {
        setEvents(upcomingOnly(snapshot.events));
        setBalances(snapshot.balances);
        setHomeSummary(snapshot.homeSummary);
        setShoppingStats(snapshot.shoppingStats);
        setDashboardLoadOk(true);
        setInitialLoading(false);
      } else {
        setEvents([]);
        setBalances([]);
        setHomeSummary(null);
        setShoppingStats({ total: 0, pending: 0 });
        setChores([]);
        setInitialLoading(true);
        setDashboardLoadOk(false);
      }
      setLoadError(false);
    }
  }, [selectedHousehold?._id]);

  /** Chores are a secondary read: failures leave the Today list without chore rows. */
  const loadChores = React.useCallback((hid: string) => {
    const cached = getCached<ChoreRotation[]>(`home:chores:${hid}`);
    if (cached) setChores(cached);
    dedupedFetch(`home:chores:${hid}`, () => choresApi.getChores(hid, format(new Date(), 'yyyy-MM-dd')), { staleTime: DEFAULT_STALE_TIME_MS })
      .then((data) => {
        if (prevHouseholdIdRef.current === hid) setChores(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        /* non-blocking */
      });
  }, []);

  const loadData = React.useCallback(async (opts?: { allowStale?: boolean }) => {
    if (!householdId) return;

    const gen = ++loadGenRef.current;
    // The pull spinner belongs to a pull; background refreshes stay quiet.
    if (!opts?.allowStale) setLoading(true);
    setLoadError(false);
    loadChores(householdId);
    try {
      const snapshot = await fetchHomeDashboard(householdId, opts?.allowStale ? DEFAULT_STALE_TIME_MS : 0);

      if (gen !== loadGenRef.current) return;

      setEvents(upcomingOnly(snapshot.events));
      setBalances(snapshot.balances);
      setHomeSummary(snapshot.homeSummary);
      setShoppingStats(snapshot.shoppingStats);
      setDashboardLoadOk(true);
    } catch (error: any) {
      if (gen !== loadGenRef.current) return;
      setDashboardLoadOk(false);
      const status = error?.response?.status;
      if (status === 403 || status === 404) {
        if (__DEV__) {
          console.warn(
            '[Home] Household unavailable — clearing selection.'
          );
        }
        setLoadError(false);
        setSelectedHousehold(null);
      } else {
        if (__DEV__) console.error('Failed to load home data:', error);
      }
      setLoadError(true);
    } finally {
      if (gen === loadGenRef.current) {
        setLoading(false);
        setInitialLoading(false);
      }
    }
  }, [householdId, setSelectedHousehold, loadChores]);

  useFocusEffect(React.useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    void loadData({ allowStale: true });
    return () => { loadGenRef.current += 1; setTickedChores(new Set()); };
  }, [loadData]));

  const getUserName = (userId: string): string => {
    if (!selectedHousehold) return 'Unknown';
    const member = selectedHousehold.members.find(m => m._id === userId);
    return member?.name || 'Unknown';
  };

  const getUserAvatar = (userId: string): string | undefined => {
    if (!selectedHousehold) return undefined;
    const member = selectedHousehold.members.find(m => m._id === userId);
    return member?.avatarUrl;
  };

  // Calculate stats
  const { share: shareInvite, copy: copyInvite } = useInvite();

  const calculateStats = () => {
    const monthlyExpenses = homeSummary?.calendarMonthTotal ?? 0;

    const pendingShopping = shoppingStats.pending;

    // Upcoming events count
    const upcomingEventsCount = events.length;

    // Net balance for current user
    let netBalance = 0;
    if (user) {
      const userOwed = balances
        .filter(b => b.fromUserId === user._id)
        .reduce((sum, b) => sum + b.amount, 0);
      const userOwedTo = balances
        .filter(b => b.toUserId === user._id)
        .reduce((sum, b) => sum + b.amount, 0);
      netBalance = userOwedTo - userOwed;
    }

    return {
      monthlyExpenses,
      pendingShopping,
      upcomingEventsCount,
      netBalance,
    };
  };

  const stats = calculateStats();
  const hasData =
    (homeSummary?.expenseCount ?? 0) > 0 ||
    events.length > 0 ||
    shoppingStats.total > 0 ||
    chores.length > 0 ||
    balances.length > 0;

  const setupExpenseDone = (homeSummary?.expenseCount ?? 0) > 0;
  const setupShoppingDone = shoppingStats.total > 0;

  // The household as circles: everyone in it, plus anyone who left with money still open.
  const members = selectedHousehold?.members;
  const circlePeople = useMemo<CirclePerson[]>(() => {
    const me = user?._id;
    const openWith = new Map(balances
      .filter((b) => b.fromUserId === me || b.toUserId === me)
      .map((b) => [b.toUserId === me ? b.fromUserId : b.toUserId, { amount: b.amount, owedToMe: b.toUserId === me }]));
    const people: CirclePerson[] = (members ?? []).map((m) => ({ id: m._id, name: m.name, avatar: m.avatarUrl, me: m._id === me, ...openWith.get(m._id) }));
    openWith.forEach((open, id) => {
      if (!people.some((p) => p.id === id)) people.push({ id, name: 'Unknown', ...open });
    });
    return people;
  }, [members, balances, user?._id]);
  const circlesWidth = width - spacing.xl * 2;
  const hiddenBalances = useMemo(() => circleLayout(circlePeople, circlesWidth, pictureHeight).hidden, [circlePeople, circlesWidth, pictureHeight]);

  const openBalances = () => {
    navigation.navigate('Expenses');
  };

  const openHousehold = (household: Household) => {
    setSelectedHousehold(household);
    // Reset, so no tab keeps showing the previous household.
    navigation.getParent()?.reset({ index: 0, routes: [{ name: 'Main' }] });
  };

  if (!selectedHousehold) {
    return (
      <View style={[styles.root, styles.centered, { backgroundColor: colors.background }]}>
        <AppText style={[styles.bodyText, { color: colors.textSecondary }]}>
          {t('home.pleaseSelectHousehold')}
        </AppText>
      </View>
    );
  }

  // Balances that involve the signed-in user, largest first.
  const myBalances = user
    ? balances
        .filter((b) => b.fromUserId === user._id || b.toUserId === user._id)
        .map((b) => {
          const owedToMe = b.toUserId === user._id;
          const otherId = owedToMe ? b.fromUserId : b.toUserId;
          return { otherId, owedToMe, amount: b.amount, name: getUserName(otherId), avatar: getUserAvatar(otherId) };
        })
        .sort((a, b) => b.amount - a.amount)
    : [];

  const net = stats.netBalance;
  const even = Math.abs(net) < 0.005;
  // A zero net can still hide open debts in both directions (owe Alice, Bob owes you): only call it settled when nothing is open.
  const settled = even && !myBalances.some((b) => b.amount >= 0.005);
  const heroLabel = settled
    ? t('home.allSettled')
    : even
      ? t('home.evenOverall')
      : net > 0
        ? t('home.youAreOwed')
        : t('home.youOwe');
  // Each person's circle speaks for itself.
  const spokenBalance = [heroLabel, settled ? null : formatCurrency(Math.abs(net), currency)].filter(Boolean).join('. ');

  // A chore ticked here stays, checked, until the screen is left, so a mis-tap can be undone.
  const myChores = user
    ? chores.filter((c) => getChoreAssigneeAt(c, new Date())?._id === user._id
        && (!isPeriodCompleted(c, new Date()) || tickedChores.has(c._id)))
    : [];
  const nextEvents = events.slice(0, HOME_EVENTS_SHOWN);
  const relativeDays = { today: t('time.today'), tomorrow: t('time.tomorrow') };
  // "Today 19:00", "Thu 19:00" within the week, then "14 Jan".
  const eventWhen = (iso: string) => {
    const date = parseISO(iso);
    const days = differenceInCalendarDays(date, new Date());
    const time = date.toLocaleTimeString(toBcp47Locale(language), { hour: 'numeric', minute: '2-digit' });
    if (days >= 0 && days <= 1) return `${days === 0 ? relativeDays.today : relativeDays.tomorrow} ${time}`;
    if (days > 1 && days < 7) return `${format(date, 'EEE', { locale: dateLocale })} ${time}`;
    return format(date, shortDatePattern(dateLocale), { locale: dateLocale });
  };
  const showSetup = dashboardLoadOk && !hasData;

  const openPerson = (userId: string) => navigation.getParent()?.navigate('Person', { userId, balances }, { pop: true });
  // With one person to settle with there is nothing to pick.
  const openPeople = myBalances.filter((b) => b.amount >= 0.005);
  const openSettleUp = () =>
    openPeople.length === 1 ? openPerson(openPeople[0].otherId) : navigation.getParent()?.navigate('SettleUp', undefined, { pop: true });

  return (
    <View style={[styles.root, { backgroundColor: colors.canvas }]}>
      <ScrollView
        ref={scrollRef}
        style={styles.root}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => { void loadData(); void refreshHousehold(); }} tintColor={colors.primary} progressViewOffset={insets.top} />
        }
      >
        <View style={{ paddingTop: insets.top + spacing.xs }}>
          <View style={styles.topRow}>
            <PressableScale
              onPress={() => setHouseholdOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={`${selectedHousehold.name}. ${t('household.yourHouseholds')}`}
              hitSlop={8}
              style={({ pressed }) => [styles.switcher, pressed && styles.pressed]}
            >
              <AppText style={[styles.switcherText, { color: colors.text }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                {selectedHousehold.name}
              </AppText>
              <Icon name="chevron-down" size={18} color={colors.textSecondary} />
            </PressableScale>
            <PressableScale
              onPress={() => navigation.getParent()?.navigate('Settings', undefined, { pop: true })}
              accessibilityRole="button"
              accessibilityLabel={t('settings.title')}
              hitSlop={6}
              style={({ pressed }) => [styles.profileButton, pressed && styles.pressed]}
            >
              <Avatar userId={user?._id} name={user?.name} uri={user?.avatarUrl} size={38} />
            </PressableScale>
          </View>

          {/* No snapshot yet (still loading, or the first load failed): don't claim a balance we never received. */}
          {initialLoading || !homeSummary ? (
            <View style={styles.hero}>
              <LoadingSkeleton width={90} height={18} />
              <LoadingSkeleton width={210} height={54} style={{ marginTop: spacing.sm }} />
              <View style={{ height: pictureHeight }} />
            </View>
          ) : showSetup ? (
            <>
              <View style={styles.hero}>
                <AppText style={[styles.heroLabel, { color: colors.textSecondary }]}>{t('home.setupInviteTitle')}</AppText>
                {selectedHousehold.joinCode ? (
                  <View style={styles.codeRow}>
                    <AppText
                      style={[styles.heroCode, { color: colors.text }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      maxFontSizeMultiplier={DISPLAY_MAX_FONT_SCALE}
                      selectable
                    >
                      {selectedHousehold.joinCode}
                    </AppText>
                    <HeaderIconButton icon="copy" accessibilityLabel={t('home.setupCopyCode')} onPress={copyInvite} />
                  </View>
                ) : null}
              </View>
              <View style={styles.circles}>
                <Circles people={circlePeople} currency={currency} width={circlesWidth} height={pictureHeight} />
              </View>
            </>
          ) : (
            <>
            <PressableScale
              onPress={openBalances}
              pressedScale={1}
              accessibilityRole="button"
              accessibilityLabel={spokenBalance}
              accessibilityHint={t('home.balanceSummary')}
            >
              <View style={styles.hero}>
                <AppText style={[styles.heroLabel, { color: colors.textSecondary }]}>
                  {settled ? t('home.settledHeroLabel') : heroLabel}
                </AppText>
                {settled ? (
                  <AppText
                    style={[styles.heroSettled, { color: colors.text }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    maxFontSizeMultiplier={DISPLAY_MAX_FONT_SCALE}
                  >
                    {t('home.settledHero')}
                  </AppText>
                ) : (
                  <Amount value={Math.abs(net)} currency={currency} size={68} fit />
                )}
              </View>
            </PressableScale>
            <View style={styles.circles}>
              <Circles people={circlePeople} currency={currency} width={circlesWidth} height={pictureHeight} onPersonPress={openPerson} />
            </View>
            </>
          )}
        </View>

        <View style={styles.field}>
          {loadError ? (
            <View style={[styles.errorBanner, { backgroundColor: colors.dangerSoft }]} accessibilityRole="alert">
              <Icon name="offline" size={20} color={colors.danger} />
              <AppText style={[styles.errorText, { color: colors.text }]}>{t('home.couldNotConnect')}</AppText>
            </View>
          ) : null}

          {initialLoading ? (
            <View style={styles.listSkeleton}>
              {[0, 1, 2].map((i) => <LoadingSkeleton key={i} width="100%" height={22} style={{ marginBottom: spacing.xxl }} />)}
            </View>
          ) : null}

          {showSetup ? (
            <>
              <PrimaryButton title={t('home.setupShareInvite')} onPress={shareInvite} style={styles.settleButton} />
              <View style={styles.list}>
                <ListRow
                  leading={<RowIcon name={setupExpenseDone ? 'check-circle' : 'money'} />}
                  title={t('home.setupStep2Title')}
                  subtitle={t('home.setupStep2Subtitle')}
                  muted={setupExpenseDone}
                  onPress={() => navigation.getParent()?.navigate('CreateExpense', undefined, { pop: true })}
                />
                <ListRow
                  leading={<RowIcon name={setupShoppingDone ? 'check-circle' : 'bag'} />}
                  title={t('home.setupStep3Title')}
                  subtitle={t('home.setupStep3Subtitle')}
                  muted={setupShoppingDone}
                  separator={false}
                  onPress={() => navigation.navigate('Shopping')}
                />
              </View>
            </>
          ) : null}

          {!initialLoading && homeSummary && !settled ? (
            <>
              <PrimaryButton title={t('home.settleUp')} onPress={openSettleUp} style={styles.settleButton} />
              {hiddenBalances > 0 ? (
                <PressableScale onPress={openBalances} accessibilityRole="button" style={styles.moreButton}>
                  <AppText style={[styles.moreText, { color: colors.primary }]}>{t('home.morePeople', { count: hiddenBalances })}</AppText>
                </PressableScale>
              ) : null}
            </>
          ) : null}

          {/* Without a snapshot this would claim "nothing to buy". */}
          {!initialLoading && !showSetup && homeSummary ? (
            <View style={styles.list}>
              {myChores.map((chore) => {
                const done = isPeriodCompleted(chore, new Date());
                return (
                  <ListRow
                    key={`chore-${chore._id}`}
                    control={
                      <CheckCircle
                        checked={done}
                        label={chore.name}
                        onPress={() => {
                          setTickedChores((prev) => new Set(prev).add(chore._id));
                          void handleToggleChoreComplete(chore);
                        }}
                      />
                    }
                    title={chore.name}
                    muted={done}
                    value={t('home.yourTurn')}
                    onPress={() => navigation.getParent()?.navigate('ChoreRotation', undefined, { pop: true })}
                  />
                );
              })}
              {nextEvents.map((event) => (
                <ListRow
                  key={`event-${event._id}`}
                  leading={<RowIcon name="calendar" />}
                  title={event.title}
                  value={eventWhen(event.date)}
                  onPress={() => navigation.navigate('Calendar')}
                />
              ))}
              <ListRow
                leading={<RowIcon name="bag" />}
                title={t('tabs.shopping')}
                value={shoppingStats.pending > 0 ? t('home.itemsToBuy', { count: shoppingStats.pending }) : t('home.nothingToBuy')}
                separator={false}
                onPress={() => navigation.navigate('Shopping')}
              />
            </View>
          ) : null}
        </View>
      </ScrollView>
      <HouseholdSheet
        visible={householdOpen}
        onClose={() => setHouseholdOpen(false)}
        onSwitch={openHousehold}
        onOpenSettings={() => navigation.getParent()?.navigate('HouseholdSettings', undefined, { pop: true })}
        onCreate={() => setCreating(true)}
      />
      <CreateHouseholdSheet visible={creating} onClose={() => setCreating(false)} onCreated={openHousehold} />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  centered: { alignItems: 'center', justifyContent: 'center', padding: spacing.xxl },
  bodyText: { fontSize: fontSizes.md, textAlign: 'center' },
  scrollContent: { flexGrow: 1 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.xl,
  },
  switcher: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs + 2, minHeight: 44, flexShrink: 1 },
  switcherText: { fontSize: fontSizes.xxl, ...display.heavy, letterSpacing: -0.5, flexShrink: 1 },
  profileButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  hero: { paddingTop: spacing.xl, paddingHorizontal: spacing.xl },
  heroLabel: { fontSize: 17, lineHeight: 23 },
  heroSettled: { fontSize: 52, lineHeight: 72, ...display.heavy, letterSpacing: -1.6 },
  codeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  heroCode: { fontSize: 52, lineHeight: 72, ...display.heavy, letterSpacing: 1, flexShrink: 1 },
  circles: { paddingHorizontal: spacing.xl, paddingTop: spacing.lg, paddingBottom: spacing.xl },
  field: { flexGrow: 1, paddingBottom: TAB_BAR_HEIGHT },
  settleButton: { marginHorizontal: spacing.xl, borderRadius: 26, minHeight: 52 },
  moreButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  moreText: { fontSize: 15, fontWeight: fontWeights.semibold },
  list: { paddingTop: spacing.sm },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.xl,
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: radii.md,
  },
  errorText: { flex: 1, fontSize: fontSizes.sm },
  listSkeleton: { paddingHorizontal: spacing.xl, paddingTop: spacing.md },
  pressed: { opacity: 0.7 },
});
