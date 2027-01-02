import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  View,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { SanctuaryScreenShell } from '../../components/sanctuary/SanctuaryScreenShell';
import { useFocusEffect } from '@react-navigation/native';
import { useHousehold } from '../../context/HouseholdContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { choresApi, ChoreRotation } from '../../api/choresApi';
import { getCached, dedupedFetch, invalidateCache, DEFAULT_STALE_TIME_MS } from '../../utils/queryCache';
import { AppText } from '../../components/AppText';
import { ChoreRotationRow } from '../../components/ChoreRotationRow';
import { useChoreCompletion } from '../../hooks/useChoreCompletion';
import { PrimaryButton } from '../../components/PrimaryButton';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadFailed } from '../../components/ui/LoadFailed';
import { Paper } from '../../components/ui/Receipt';
import { SectionHeading } from '../../components/ui/Group';
import { useThemeColors, spacing } from '../../theme';
import { format, startOfWeek } from 'date-fns';
import { getDateFnsLocale } from '../../utils/dateLocales';
import { getChorePeriodStart, getUpcomingAssignees, toServerDay } from '../../utils/choreSchedule';
import { usePageLayout } from '../../hooks/usePageLayout';

export const ChoreRotationScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { selectedHousehold } = useHousehold();
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const colors = useThemeColors();
  const { column } = usePageLayout();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const dateFnsLocale = useMemo(() => getDateFnsLocale(language), [language]);
  const [chores, setChores] = useState<ChoreRotation[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });
  const weekKey = format(weekStart, 'yyyy-MM-dd');

  const { handleToggleChoreComplete } = useChoreCompletion({
    selectedHousehold,
    user,
    setChores,
    t,
    cacheKeyPrefix: 'chores',
  });

  const loadChores = useCallback(async (opts?: { allowStale?: boolean }) => {
    if (!selectedHousehold) return;
    const key = `chores:${selectedHousehold._id}:${weekKey}`;

    const cached = getCached<ChoreRotation[]>(key);
    if (cached) {
      setChores(cached);
    } else {
      setLoading(true);
    }
    setLoadFailed(false);
    try {
      const data = await dedupedFetch<ChoreRotation[]>(
        key,
        () => choresApi.getChores(selectedHousehold._id, weekKey),
        { staleTime: opts?.allowStale ? DEFAULT_STALE_TIME_MS : 0 }
      );
      setChores(data);
    } catch (error: any) {
      if (__DEV__) console.error('Failed to load chores:', error);
      setLoadFailed(!getCached(key));
    } finally {
      setLoading(false);
    }
  }, [selectedHousehold, weekKey]);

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
                        invalidateCache(`chores:${selectedHousehold._id}`);
                        invalidateCache(`calendar:${selectedHousehold._id}`);
                        invalidateCache(`home:dashboard:${selectedHousehold._id}`);
                        loadChores();
                      } catch (e: any) {
                        Alert.alert(
                          t('common.error'),
                          e.response?.data?.error || t('alerts.somethingWentWrong')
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
    [selectedHousehold, user, t, loadChores]
  );

  useEffect(() => {
    if (selectedHousehold) loadChores();
  }, [selectedHousehold, loadChores]);

  useFocusEffect(
    React.useCallback(() => {
      if (selectedHousehold) loadChores({ allowStale: true });
    }, [selectedHousehold, loadChores])
  );

  if (!selectedHousehold) {
    return (
      <SanctuaryScreenShell edges={['bottom']} innerStyle={styles.container}>
        <View style={styles.emptyContainer}>
          <AppText style={styles.emptyText}>{t('alerts.selectHousehold')}</AppText>
        </View>
      </SanctuaryScreenShell>
    );
  }

  return (
    <SanctuaryScreenShell edges={[]} innerStyle={styles.container}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[column, { paddingBottom: spacing.xxl }]}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadChores} tintColor={colors.primary} />}
      >
        <SectionHeading title={t('chores.thisWeek')} />

        {loading && chores.length === 0 ? (
          <View style={{ paddingVertical: spacing.xxl, alignItems: 'center' }}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : loadFailed && chores.length === 0 ? (
          <LoadFailed onRetry={() => { void loadChores(); }} />
        ) : chores.length === 0 ? (
          <EmptyState
            icon="repeat"
            title={t('chores.noChores')}
            message={t('chores.noChoresDescription')}
            actionLabel={t('chores.addChore')}
            onAction={() => navigation.navigate('CreateChore', undefined, { pop: true })}
            variant="minimal"
          />
        ) : (
          <>
            <Paper style={styles.choreList}>
              {chores.map((chore, i) => {
                const [next] = getUpcomingAssignees(chore, new Date(), 1, dateFnsLocale);
                return (
                  <ChoreRotationRow
                    key={chore._id}
                    chore={chore}
                    user={user}
                    referenceDate={new Date()}
                    onToggleComplete={handleToggleChoreComplete}
                    onGiveTo={handleGiveToChore}
                    onPress={() => navigation.navigate('CreateChore', { editingChore: chore }, { pop: true })}
                    detail={next ? t('chores.upcoming', { list: next.label }) : undefined}
                    t={t}
                    colors={colors}
                    isLast={i === chores.length - 1}
                  />
                );
              })}
            </Paper>
            <View style={styles.addButtonWrap}>
              <PrimaryButton
                title={t('chores.addChore')}
                icon="plus"
                onPress={() => navigation.navigate('CreateChore', undefined, { pop: true })}
              />
            </View>
          </>
        )}
      </ScrollView>
    </SanctuaryScreenShell>
  );
};

const createStyles = (colors: ReturnType<typeof useThemeColors>) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas },
  scrollView: { flex: 1 },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xxl
  },
  emptyText: { fontSize: 17, color: colors.textSecondary },
  choreList: { paddingHorizontal: 0, paddingTop: spacing.xxs, paddingBottom: spacing.xxs },
  addButtonWrap: { paddingHorizontal: spacing.xl, paddingTop: spacing.md },
});
