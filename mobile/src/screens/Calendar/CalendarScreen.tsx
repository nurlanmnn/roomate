import type { ScrollViewInstance } from 'react-native';
import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import {
  AccessibilityInfo,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useHousehold } from '../../context/HouseholdContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { eventsApi, Event } from '../../api/eventsApi';
import { choresApi, ChoreRotation } from '../../api/choresApi';
import { EventCard } from '../../components/EventCard';
import { Paper } from '../../components/ui/Receipt';
import { ScreenHeader, HeaderIconButton, StatusBarCover } from '../../components/ui/ScreenHeader';
import { ChipRow } from '../../components/ui/ChipRow';
import { ListRow, RowIcon } from '../../components/ui/ListRow';
import { CalendarView } from '../../components/CalendarView';
import { AppText } from '../../components/AppText';
import { formatCalendarListDateHeader } from '../../utils/dateHelpers';
import { getDateFnsLocale, shortDatePattern } from '../../utils/dateLocales';
import { display, useThemeColors, fontWeights, spacing } from '../../theme';
import {
  format,
  isSameDay,
  isToday,
  isThisYear,
  parseISO,
  startOfWeek,
} from 'date-fns';
import {
  getCached,
  dedupedFetch,
  invalidateCache,
  subscribe as subscribeCache,
  DEFAULT_STALE_TIME_MS,
} from '../../utils/queryCache';
import { fetchAll } from '../../utils/fetchAll';
import { ChoreRotationRow } from '../../components/ChoreRotationRow';
import { useChoreCompletion } from '../../hooks/useChoreCompletion';
import {
  getChoreAssigneeAt,
  getChorePeriodBounds,
  getChorePeriodStart,
  toServerDay,
} from '../../utils/choreSchedule';
import { usePageLayout } from '../../hooks/usePageLayout';
import { useTabBarSpace } from '../../hooks/useTabBarSpace';

type CalendarSnapshot = { events: Event[]; chores: ChoreRotation[] };
const calendarKey = (householdId: string, weekKey: string) =>
  `calendar:${householdId}:${weekKey}`;
const calendarInvalidatePrefix = (householdId: string) => `calendar:${householdId}`;

type ViewMode = 'upcoming' | 'past' | 'all';

const VIEW_MODES: ViewMode[] = ['upcoming', 'past', 'all'];

const CALENDAR_LIST_PAGE_SIZE = 5;

export const CalendarScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { selectedHousehold, setSelectedHousehold } = useHousehold();
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const colors = useThemeColors();
  const { column, gutter } = usePageLayout();
  const tabBarSpace = useTabBarSpace();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [reduceMotion, setReduceMotion] = useState(true);
  const reduceMotionRef = useRef(true);
  reduceMotionRef.current = reduceMotion;
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active) setReduceMotion(enabled);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { active = false; subscription.remove(); };
  }, []);
  const dateFnsLocale = useMemo(() => getDateFnsLocale(language), [language]);
  const listRelativeDayLabels = useMemo(
    () => ({
      today: t('time.today'),
      yesterday: t('time.yesterday'),
      tomorrow: t('time.tomorrow'),
    }),
    [t]
  );
  const initialWeek = format(startOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd');
  const initialSnapshot = selectedHousehold ? getCached<CalendarSnapshot>(calendarKey(selectedHousehold._id, initialWeek)) : undefined;
  const [events, setEvents] = useState<Event[]>(() => initialSnapshot?.events ?? []);
  const [chores, setChores] = useState<ChoreRotation[]>(() => initialSnapshot?.chores ?? []);
  const [loading, setLoading] = useState(false);
  // Show empty states only after loading.
  const [loadedHouseholdId, setLoadedHouseholdId] = useState(initialSnapshot ? selectedHousehold?._id : undefined);
  const hasLoaded = !!selectedHousehold && loadedHouseholdId === selectedHousehold._id;
  const [loadFailed, setLoadFailed] = useState(false);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [showMonth, setShowMonth] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(new Date());
  const [viewMode, setViewMode] = useState<ViewMode>('upcoming');
  const [calendarListVisibleCount, setCalendarListVisibleCount] = useState(CALENDAR_LIST_PAGE_SIZE);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const loadEventsRef = useRef<((opts?: { allowStale?: boolean }) => void) | undefined>(undefined);
  const loadRequestIdRef = useRef(0);

  const isCreator = (event: Event) => event.createdBy?._id === user?._id;

  useEffect(() => {
    setCalendarListVisibleCount(CALENDAR_LIST_PAGE_SIZE);
  }, [viewMode, events.length]);

  useFocusEffect(
    useCallback(() => {
      scrollRef.current?.scrollTo({ y: 0, animated: !reduceMotionRef.current });
      loadEventsRef.current?.({ allowStale: true });
    }, [])
  );

  const loadEvents = useCallback(async (opts?: { allowStale?: boolean }) => {
    if (!selectedHousehold) return;
    const requestId = ++loadRequestIdRef.current;
    const householdId = selectedHousehold._id;
    const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });
    const weekKey = format(weekStart, 'yyyy-MM-dd');
    const key = calendarKey(householdId, weekKey);

    // Show cached data before fetching.
    const cached = getCached<CalendarSnapshot>(key);
    if (cached) {
      setEvents(cached.events);
      setLoadedHouseholdId(householdId);
      setChores(cached.chores);
    } else {
      setLoading(true);
    }
    setLoadFailed(false);
    try {
      const snapshot = await dedupedFetch<CalendarSnapshot>(key, async () => {
        const [eventsData, choresData] = await Promise.all([
          fetchAll<Event>((page) => eventsApi.getEvents(householdId, page)),
          // If only the chores fail, keep the ones already known rather than showing none.
          choresApi.getChores(householdId, weekKey).catch((error) => {
            const known = getCached<CalendarSnapshot>(key)?.chores;
            if (!known) throw error;
            return known;
          }),
        ]);
        return { events: eventsData, chores: choresData };
      }, { staleTime: opts?.allowStale ? DEFAULT_STALE_TIME_MS : 0 });
      if (requestId !== loadRequestIdRef.current) return;
      setEvents(snapshot.events);
      setChores(snapshot.chores);
      setLoadedHouseholdId(selectedHousehold._id);
    } catch (error: any) {
      if (requestId !== loadRequestIdRef.current) return;
      if (__DEV__) console.error('Failed to load events:', error);
      if (error?.response?.status === 403) {
        setSelectedHousehold(null);
      }
      setLoadFailed(true);
    } finally {
      if (requestId === loadRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, [selectedHousehold, setSelectedHousehold]);

  useEffect(() => {
    loadEventsRef.current = loadEvents;
  }, [loadEvents]);

  useEffect(() => {
    if (selectedHousehold) loadEvents();
  }, [selectedHousehold, loadEvents]);

  // Reflect event saves from the shared cache immediately.
  useEffect(() => {
    if (!selectedHousehold) return;
    const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });
    const key = calendarKey(selectedHousehold._id, format(weekStart, 'yyyy-MM-dd'));
    const sync = () => {
      const snapshot = getCached<CalendarSnapshot>(key);
      if (!snapshot) return;
      setEvents(snapshot.events);
      setChores(snapshot.chores);
    };
    return subscribeCache(key, sync);
  }, [selectedHousehold?._id]);

  const handleEditEvent = (event: Event) => {
    navigation.navigate('CreateEvent', { editingEvent: event }, { pop: true });
  };

  const handleDeleteEvent = (event: Event) => {
    Alert.alert(t('common.delete'), t('calendar.deleteEventConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          // Optimistic remove.
          setEvents((curr) => curr.filter((e) => e._id !== event._id));
          try {
            await eventsApi.deleteEvent(event._id);
            if (selectedHousehold) {
              invalidateCache(calendarInvalidatePrefix(selectedHousehold._id));
              invalidateCache(`home:dashboard:${selectedHousehold._id}`);
            }
          } catch (error: any) {
            // Put back only this one; the list may have changed since.
            setEvents((curr) => (curr.some((e) => e._id === event._id) ? curr : [event, ...curr]));
            Alert.alert(t('common.error'), error.response?.data?.error || t('alerts.somethingWentWrong'));
          }
        },
      },
    ]);
  };

  const handleAddEventOnDate = useCallback((date: Date) => {
    navigation.navigate('CreateEvent', { preselectedDate: date.toISOString() }, { pop: true });
  }, [navigation]);

  useEffect(() => {
    return navigation.addListener('tabAdd' as any, () => {
      if (selectedHousehold) handleAddEventOnDate(selectedDate);
    });
  }, [navigation, selectedHousehold, selectedDate, handleAddEventOnDate]);

  const handleSelectDate = useCallback((date: Date) => {
    setSelectedDate(date);
    setVisibleMonth(date);
  }, []);

  const { handleToggleChoreComplete } = useChoreCompletion({
    selectedHousehold,
    user,
    setChores,
    t,
    cacheKeyPrefix: 'calendar',
  });

  const handleGiveToChore = useCallback(
    (chore: ChoreRotation, referenceDate: Date) => {
      if (!selectedHousehold || !user) return;

      const periodStart = getChorePeriodStart(chore, referenceDate);
      if (!periodStart) return;

      const otherMembers = chore.rotationOrder.filter((m) => m._id !== user._id);
      if (otherMembers.length === 0) return;

      const periodStartIso = toServerDay(periodStart);

      Alert.alert(
        t('chores.giveTo'),
        undefined,
        [
          { text: t('common.cancel'), style: 'cancel' },
          ...otherMembers.map((member) => ({
            text: t('chores.swapWeek', { name: member.name }),
            onPress: () => {
              Alert.alert(
                t('chores.giveTo'),
                t('chores.overrideConfirm', { name: member.name }),
                [
                  { text: t('common.cancel'), style: 'cancel' },
                  {
                    text: t('common.confirm'),
                    onPress: async () => {
                      try {
                        await choresApi.setOverride(chore._id, periodStartIso, member._id);
                        invalidateCache(`calendar:${selectedHousehold._id}`);
                        invalidateCache(`chores:${selectedHousehold._id}`);
                        invalidateCache(`home:dashboard:${selectedHousehold._id}`);
                        loadEvents();
                      } catch (error: any) {
                        Alert.alert(
                          t('common.error'),
                          error?.response?.data?.error || t('alerts.somethingWentWrong')
                        );
                      }
                    },
                  },
                ]
              );
            },
          })),
        ],
        { cancelable: true }
      );
    },
    [selectedHousehold, user, t, loadEvents]
  );

  const eventDates = useMemo(() => events.map((e) => e.date), [events]);

  const calendarMonth = showMonth ? visibleMonth : selectedDate;

  const selectedDateEvents = useMemo(() => {
    return events.filter((e) => isSameDay(parseISO(e.date), selectedDate));
  }, [events, selectedDate]);

  const selectedDateChores = useMemo(() => chores.filter((chore) => (
    getChorePeriodBounds(chore, selectedDate) && getChoreAssigneeAt(chore, selectedDate)
  )), [chores, selectedDate]);

  const filteredEvents = useMemo(() => {
    // Compare full date+time so today's events move to Past after they occur (not at midnight).
    const now = new Date();

    switch (viewMode) {
      case 'upcoming':
        return events
          // The selected day's events are already listed above.
          .filter((e) => new Date(e.date) >= now && !isSameDay(new Date(e.date), selectedDate))
          .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      case 'past':
        return events
          .filter((e) => new Date(e.date) < now)
          .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      case 'all':
      default:
        return [...events].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    }
  }, [events, viewMode, selectedDate]);

  const pagedListEvents = useMemo(
    () => filteredEvents.slice(0, calendarListVisibleCount),
    [filteredEvents, calendarListVisibleCount]
  );

  const eventsByDate = useMemo(() => {
    const grouped: Record<string, Event[]> = {};
    pagedListEvents.forEach((event) => {
      const dateKey = format(parseISO(event.date), 'yyyy-MM-dd');
      (grouped[dateKey] ||= []).push(event);
    });
    return grouped;
  }, [pagedListEvents]);

  const hasMoreCalendarEvents = calendarListVisibleCount < filteredEvents.length;

  const listSectionTitle =
    viewMode === 'upcoming'
      ? t('home.upcomingEvents')
      : viewMode === 'past'
        ? t('calendar.past')
        : t('home.events');

  const filterLabel = (mode: ViewMode) => {
    if (mode === 'upcoming') return t('calendar.upcoming');
    if (mode === 'past') return t('calendar.past');
    return t('time.all');
  };

  const renderEvent = (event: Event, index: number, dayEvents: Event[]) => (
    <EventCard
      key={event._id}
      event={event}
      separator={index < dayEvents.length - 1}
      onPress={isCreator(event) ? () => Alert.alert(event.title, undefined, [
        { text: t('common.edit'), onPress: () => handleEditEvent(event) },
        { text: t('common.delete'), style: 'destructive', onPress: () => handleDeleteEvent(event) },
        { text: t('common.cancel'), style: 'cancel' },
      ]) : undefined}
    />
  );

  const sentenceCase = (text: string) => text.charAt(0).toLocaleUpperCase(language) + text.slice(1);
  const monthLabel = format(calendarMonth, isThisYear(calendarMonth) ? 'LLLL' : 'LLLL yyyy', { locale: dateFnsLocale });
  const calendar = (
    <CalendarView
      embedded
      mode={showMonth ? 'month' : 'week'}
      selectedDate={selectedDate}
      onSelectDate={handleSelectDate}
      visibleMonth={visibleMonth}
      onChangeMonth={setVisibleMonth}
      eventDates={eventDates}
      onAddEvent={handleAddEventOnDate}
    />
  );

  return (
    <View style={styles.container}>
      <ScreenHeader
        style={gutter}
        title={showMonth ? t('tabs.calendar') : sentenceCase(monthLabel)}
        right={selectedHousehold ? <>
          <HeaderIconButton
            icon="calendar"
            accessibilityLabel={t(showMonth ? 'calendar.showWeek' : 'calendar.showMonth')}
            onPress={() => {
              setVisibleMonth(selectedDate);
              setShowMonth((value) => !value);
              scrollRef.current?.scrollTo({ y: 0, animated: !reduceMotionRef.current });
            }}
          />
          {!isToday(selectedDate) ? (
            <HeaderIconButton
              icon="today"
              accessibilityLabel={t('calendar.today')}
              onPress={() => handleSelectDate(new Date())}
            />
          ) : null}
        </> : undefined}
      />
      {!selectedHousehold ? (
        <View style={styles.emptyContainer}><AppText style={styles.emptyText}>{t('alerts.selectHousehold')}</AppText></View>
      ) : <>
        {!showMonth ? <View style={gutter}>{calendar}</View> : null}
        <ScrollView
          ref={scrollRef}
          style={styles.scrollView}
          contentContainerStyle={[column, { paddingBottom: tabBarSpace + spacing.md }]}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={loadEvents} tintColor={colors.primary} />}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          showsVerticalScrollIndicator={false}
        >
          {showMonth ? calendar : null}

          <View style={styles.daySlip}>
          <Paper style={styles.slip}>
          <AppText accessibilityRole="header" style={styles.slipHeading}>
            {isToday(selectedDate) ? t('calendar.today') : sentenceCase(format(selectedDate, shortDatePattern(dateFnsLocale, { weekday: true }), { locale: dateFnsLocale }))}
          </AppText>
          {selectedDateChores.map((chore, index) => (
            <ChoreRotationRow
              key={`sel-${chore._id}`}
              chore={chore}
              user={user}
              referenceDate={selectedDate}
              onToggleComplete={handleToggleChoreComplete}
              onGiveTo={handleGiveToChore}
              t={t}
              colors={colors}
              showDoneBy
              isLast={index === selectedDateChores.length - 1 && selectedDateEvents.length === 0}
            />
          ))}
          {selectedDateEvents.map(renderEvent)}
          {hasLoaded && selectedDateEvents.length === 0 && selectedDateChores.length === 0 ? (
            <ListRow
              title={t('calendar.addEvent')}
              subtitle={t('chores.noChoresOnDay')}
              leading={<RowIcon name="plus" />}
              onPress={() => handleAddEventOnDate(selectedDate)}
              separator={false}
            />
          ) : null}
          </Paper>
          </View>

          {/* With no events at all, the line under the selected day already says so. */}
          {hasLoaded && events.length === 0 ? null : <>
          <AppText accessibilityRole="header" style={styles.sectionHeading}>{listSectionTitle}</AppText>
          <ChipRow
            options={VIEW_MODES.map((mode) => ({ value: mode, label: filterLabel(mode) }))}
            selected={viewMode}
            onSelect={setViewMode}
            inset={spacing.xl}
            style={styles.filterRow}
          />
          {loading && events.length === 0 ? (
            <View style={styles.emptyContainer}><ActivityIndicator size="large" color={colors.primary} /></View>
          ) : loadFailed && !hasLoaded ? (
            <ListRow
              title={t('common.loadFailed')}
              subtitle={t('common.loadFailedHint')}
              value={t('common.retry')}
              leading={<RowIcon name="offline" />}
              onPress={() => { void loadEvents(); }}
              separator={false}
            />
          ) : Object.keys(eventsByDate).length === 0 ? (
            <ListRow
              title={t('calendar.noEvents')}
              muted
              separator={false}
            />
          ) : (
            <Paper style={styles.slip}>
            {Object.entries(eventsByDate).map(([dateKey, dateEvents]) => (
            <View key={dateKey}>
              <AppText accessibilityRole="header" style={styles.dayHeading}>
                {formatCalendarListDateHeader(dateKey, dateFnsLocale, listRelativeDayLabels)}
              </AppText>
              {dateEvents.map(renderEvent)}
            </View>
            ))}
            </Paper>
          )}
          {hasMoreCalendarEvents ? (
            <TouchableOpacity
              style={styles.loadMore}
              onPress={() => setCalendarListVisibleCount((n) => n + CALENDAR_LIST_PAGE_SIZE)}
              accessibilityRole="button"
            >
              <AppText style={styles.actionText}>{t('common.loadMore')} ({pagedListEvents.length}/{filteredEvents.length})</AppText>
            </TouchableOpacity>
          ) : null}
          </>}

          {hasLoaded ? <>
            <View style={styles.sectionRow}>
              <AppText accessibilityRole="header" style={styles.sectionTitle}>{t('chores.choreRotation')}</AppText>
              <TouchableOpacity
                style={styles.sectionAction}
                accessibilityRole="button"
                onPress={() => navigation.getParent()?.navigate('ChoreRotation', undefined, { pop: true })}
              >
                <AppText style={styles.actionText}>{t(chores.length > 0 ? 'chores.manage' : 'chores.setUp')}</AppText>
              </TouchableOpacity>
            </View>
            {/* The chores themselves are listed under the selected day. */}
            {chores.length === 0 ? (
              <ListRow
                title={t('chores.setUpDescription')}
                leading={<RowIcon name="repeat" />}
                separator={false}
                onPress={() => navigation.getParent()?.navigate('ChoreRotation', undefined, { pop: true })}
              />
            ) : null}
          </> : null}
        </ScrollView>
      </>}
      <StatusBarCover />
    </View>
  );
};

const createStyles = (colors: ReturnType<typeof useThemeColors>) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas },
  scrollView: { flex: 1 },
  sectionHeading: { fontSize: 20, lineHeight: 26, ...display.bold, color: colors.text, paddingHorizontal: spacing.xl, paddingTop: spacing.xl, paddingBottom: spacing.xs },
  daySlip: { marginTop: spacing.xs },
  slip: { paddingHorizontal: 0, paddingTop: spacing.sm, paddingBottom: spacing.xxs },
  slipHeading: { fontSize: 24, lineHeight: 31, ...display.heavy, letterSpacing: -0.4, color: colors.text, paddingHorizontal: spacing.xl, paddingTop: spacing.xs },
  dayHeading: { fontSize: 15, lineHeight: 20, fontWeight: fontWeights.semibold, color: colors.textSecondary, paddingHorizontal: spacing.xl, paddingTop: spacing.sm },
  sectionRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.sm, paddingHorizontal: spacing.xl, paddingTop: spacing.xl },
  sectionTitle: { fontSize: 20, lineHeight: 26, ...display.bold, color: colors.text, flexShrink: 1 },
  sectionAction: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  emptyContainer: { padding: spacing.xxl, alignItems: 'center' },
  emptyText: { fontSize: 17, color: colors.textSecondary, textAlign: 'center' },
  actionText: { fontSize: 15, color: colors.primary, flexShrink: 1 },
  filterRow: { marginBottom: spacing.sm },
  loadMore: { minHeight: 44, padding: spacing.md, alignItems: 'center' },
});
