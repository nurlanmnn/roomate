import { ProofImage } from '../../components/ProofImage';
import { Icon } from '../../components/ui/Icon';
import { startOfMonth, startOfYear, subMonths } from 'date-fns';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Settlement, settlementsApi } from '../../api/settlementsApi';
import { AppText } from '../../components/AppText';
import { SanctuaryScreenShell } from '../../components/sanctuary/SanctuaryScreenShell';
import { formatCurrency } from '../../utils/formatCurrency';
import { Avatar } from '../../components/ui/Avatar';
import { ChipRow } from '../../components/ui/ChipRow';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadFailed } from '../../components/ui/LoadFailed';
import { Paper, ReceiptCut, ReceiptLine } from '../../components/ui/Receipt';
import { useAuth } from '../../context/AuthContext';
import { useHousehold } from '../../context/HouseholdContext';
import { useLanguage } from '../../context/LanguageContext';
import { useReportPopup } from '../../hooks/useOpenPopups';
import { display, fontWeights, spacing, useReduceMotion, useThemeColors } from '../../theme';
import { formatDate } from '../../utils/dateHelpers';
import { firstNameOf } from '../../utils/firstName';
import { monthTitle } from '../../utils/monthTitle';
import { getDateFnsLocale } from '../../utils/dateLocales';
import { dedupedFetch, getCached } from '../../utils/queryCache';
import { useHouseholdCurrency } from '../../utils/useHouseholdCurrency';
import { usePageLayout } from '../../hooks/usePageLayout';

type DateFilter = 'all' | 'month' | '3months' | '6months' | 'year';

const SETTLEMENTS_PAGE_SIZE = 30;

type SettlementsSnapshot = {
  settlements: Settlement[];
  total: number;
};

const settlementHistoryKey = (householdId: string, dateFilter: DateFilter) =>
  `settlements:${householdId}:history:${dateFilter}:page0`;

const getDateFilterStart = (dateFilter: DateFilter): string | undefined => {
  const now = new Date();
  switch (dateFilter) {
    case 'month':
      return startOfMonth(now).toISOString();
    case '3months':
      return subMonths(now, 3).toISOString();
    case '6months':
      return subMonths(now, 6).toISOString();
    case 'year':
      return startOfYear(now).toISOString();
    case 'all':
    default:
      return undefined;
  }
};

export const SettlementHistoryScreen: React.FC<{ navigation: any; }> = () => {
  const { selectedHousehold } = useHousehold();
  const { user } = useAuth();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { column, gutter } = usePageLayout();
  const { t, language } = useLanguage();
  const dateFnsLocale = useMemo(() => getDateFnsLocale(language), [language]);
  const relativeDayLabels = useMemo(
    () => ({
      today: t('time.today'),
      yesterday: t('time.yesterday'),
      tomorrow: t('time.tomorrow'),
    }),
    [t]
  );
  const currency = useHouseholdCurrency();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: {
          flex: 1,
          backgroundColor: colors.canvas,
        },
        scrollView: {
          flex: 1,
        },
        scrollContent: {
          flexGrow: 1,
          paddingBottom: spacing.xxl,
        },
        emptyContainer: {
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          padding: spacing.xl,
          minHeight: 400,
        },
        loadingText: {
          fontSize: 17,
          color: colors.textSecondary,
          textAlign: 'center',
          marginTop: spacing.xl,
        },
        proofModalOverlay: {
          flex: 1,
          backgroundColor: colors.canvas,
          justifyContent: 'center',
          alignItems: 'center',
        },
        proofModalClose: {
          minWidth: 44,
          minHeight: 44,
          alignItems: 'center',
          justifyContent: 'center',
          position: 'absolute',
          right: spacing.xl,
          zIndex: 10,
          padding: spacing.xs,
        },
        proofModalImage: {
          width: '90%',
          height: '80%',
        },
        month: { marginTop: spacing.md },
        monthTitle: { fontSize: 24, lineHeight: 31, ...display.heavy, letterSpacing: -0.4, color: colors.text },
        filters: { paddingTop: spacing.md },
        loadMoreButton: {
          minHeight: 44,
          alignItems: 'center',
          paddingVertical: spacing.md,
          paddingHorizontal: spacing.xl,
        },
        loadMoreText: {
          fontSize: 14,
          fontWeight: fontWeights.semibold,
          color: colors.primary,
        },
      }),
    [colors]
  );
  const initialPage = selectedHousehold ? getCached<SettlementsSnapshot>(settlementHistoryKey(selectedHousehold._id, 'all')) : undefined;
  const [settlements, setSettlements] = useState<Settlement[]>(() => initialPage?.settlements ?? []);
  const [totalCount, setTotalCount] = useState(() => initialPage?.total ?? 0);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const reduceMotion = useReduceMotion();
  const lastProofImageRef = useRef<string | null>(null);
  const [selectedProofImage, setSelectedProofImage] = useState<string | null>(null);
  useReportPopup(selectedProofImage !== null);
  if (selectedProofImage) lastProofImageRef.current = selectedProofImage;
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const loadRequestIdRef = useRef(0);

  const loadSettlements = useCallback(async () => {
    if (!selectedHousehold) return;

    const requestId = ++loadRequestIdRef.current;
    setLoadFailed(false);
    const key = settlementHistoryKey(selectedHousehold._id, dateFilter);
    const cached = getCached<SettlementsSnapshot>(key);
    if (cached) {
      setSettlements(cached.settlements);
      setTotalCount(cached.total);
    } else {
      setSettlements([]);
      setTotalCount(0);
      setLoading(true);
    }

    try {
      const snapshot = await dedupedFetch<SettlementsSnapshot>(key, async () => {
        const raw = await settlementsApi.getSettlements(selectedHousehold._id, {
          limit: SETTLEMENTS_PAGE_SIZE,
          skip: 0,
          fromDate: getDateFilterStart(dateFilter),
          includeProof: true,
        });
        if (Array.isArray(raw)) {
          return { settlements: raw, total: raw.length };
        }
        return { settlements: raw.items, total: raw.total };
      });
      if (requestId !== loadRequestIdRef.current) return;
      setSettlements(snapshot.settlements);
      setTotalCount(snapshot.total);
    } catch (error) {
      if (requestId !== loadRequestIdRef.current) return;
      if (__DEV__) console.error('Failed to load settlements', error);
      if (!cached) {
        setLoadFailed(true);
        setSettlements([]);
        setTotalCount(0);
      }
    } finally {
      if (requestId === loadRequestIdRef.current) setLoading(false);
    }
  }, [selectedHousehold, dateFilter]);

  useEffect(() => {
    if (selectedHousehold) {
      loadSettlements();
    }
  }, [selectedHousehold, dateFilter, loadSettlements]);

  /** Someone who has since left the household still has the name the payment came with. */
  const partyOf = (party: Settlement['fromUserId']) => {
    const sent = typeof party === 'object' && party !== null ? party : undefined;
    const member = selectedHousehold?.members.find((m) => m._id === (sent?._id ?? party));
    return { name: firstNameOf(member?.name || sent?.name || t('common.someone')), avatarUrl: member?.avatarUrl };
  };

  const months = useMemo(() => {
    const groups: { title: string; rows: Settlement[] }[] = [];
    for (const settlement of settlements) {
      const title = monthTitle(new Date(settlement.date), dateFnsLocale);
      if (groups[groups.length - 1]?.title !== title) groups.push({ title, rows: [] });
      groups[groups.length - 1].rows.push(settlement);
    }
    return groups;
  }, [settlements, dateFnsLocale]);

  const hasMoreSettlements = settlements.length < totalCount;

  const loadMoreSettlements = useCallback(async () => {
    if (!selectedHousehold || loadingMore || !hasMoreSettlements) return;
    setLoadingMore(true);
    const requestId = loadRequestIdRef.current;
    try {
      const raw = await settlementsApi.getSettlements(selectedHousehold._id, {
        limit: SETTLEMENTS_PAGE_SIZE,
        skip: settlements.length,
        fromDate: getDateFilterStart(dateFilter),
        includeProof: true,
      });
      // The period was changed while this page was on its way.
      if (Array.isArray(raw) || requestId !== loadRequestIdRef.current) return;
      setSettlements((prev) => [...prev, ...raw.items]);
      setTotalCount(raw.total);
    } catch (error) {
      if (__DEV__) console.error('Failed to load more settlements', error);
    } finally {
      setLoadingMore(false);
    }
  }, [selectedHousehold, loadingMore, hasMoreSettlements, settlements.length, dateFilter]);

  if (!selectedHousehold || !user) {
    return (
      <SanctuaryScreenShell edges={['bottom']} innerStyle={styles.container}>
        <View style={styles.emptyContainer}>
          <AppText>{t('alerts.selectHousehold')}</AppText>
        </View>
      </SanctuaryScreenShell>
    );
  }

  return (
    <SanctuaryScreenShell edges={[]} innerStyle={styles.container}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, column]}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadSettlements} />}
        showsVerticalScrollIndicator={false}
      >
        <ChipRow
          inset={spacing.xl}
          style={styles.filters}
          selected={dateFilter}
          onSelect={setDateFilter}
          options={(['all', 'month', '3months', '6months', 'year'] as DateFilter[]).map((filter) => ({
              value: filter,
              label:
                filter === 'all'
                  ? t('time.all')
                  : filter === 'month'
                    ? t('time.month')
                    : filter === '3months'
                      ? t('monthlyTrend.lastNMonths', { count: 3 })
                      : filter === '6months'
                        ? t('monthlyTrend.lastNMonths', { count: 6 })
                        : t('time.year'),
            }))}
        />

        {loading ? (
          <View style={styles.emptyContainer}>
            <AppText style={styles.loadingText}>{t('settlementHistory.loading')}</AppText>
          </View>
        ) : loadFailed ? (
          <LoadFailed onRetry={() => { void loadSettlements(); }} />
        ) : settlements.length === 0 ? (
          <View style={styles.emptyContainer}>
            <EmptyState
              icon="receipt"
              title={
                totalCount === 0
                  ? t('settlementHistory.noSettlements')
                  : t('settlementHistory.noSettlementsInPeriod')
              }
              message={
                totalCount === 0
                  ? t('settlementHistory.noSettlementsDescription')
                  : t('settlementHistory.tryDifferentPeriod')
              }
              variant="minimal"
            />
          </View>
        ) : (
          <View>
            {months.map(({ title, rows }) => (
              <View key={title} style={styles.month}>
                <Paper>
                  <AppText accessibilityRole="header" style={styles.monthTitle}>{title}</AppText>
                  <ReceiptCut />
                  {rows.map((settlement) => {
                    const from = partyOf(settlement.fromUserId);
                    const line = t('settlementHistory.personPaidPerson', { from: from.name, to: partyOf(settlement.toUserId).name });
                    const note = [settlement.method, formatDate(settlement.date, dateFnsLocale, relativeDayLabels), settlement.note].filter(Boolean).join(', ');
                    const proof = settlement.proofImageUrl;
                    return (
                      <ReceiptLine
                        key={settlement._id}
                        leading={<Avatar name={from.name} uri={from.avatarUrl} size={36} />}
                        label={line}
                        note={note}
                        link={proof ? t('settlementHistory.viewProof') : undefined}
                        value={settlement.amount}
                        currency={currency}
                        onPress={proof ? () => setSelectedProofImage(proof) : undefined}
                        accessibilityLabel={[line, formatCurrency(settlement.amount, currency), note, proof ? t('settlementHistory.viewProof') : null].filter(Boolean).join(', ')}
                      />
                    );
                  })}
                </Paper>
              </View>
            ))}
            {hasMoreSettlements ? (
              <TouchableOpacity
                accessibilityRole="button"
                style={styles.loadMoreButton}
                onPress={loadMoreSettlements}
                activeOpacity={0.75}
              >
                {loadingMore ? (
                  <AppText style={styles.loadMoreText}>{t('settlementHistory.loading')}</AppText>
                ) : (
                  <AppText style={styles.loadMoreText}>
                    {t('common.loadMore')} ({settlements.length}/{totalCount})
                  </AppText>
                )}
              </TouchableOpacity>
            ) : null}
          </View>
        )}
      </ScrollView>

      {/* Proof Image Modal */}
      <Modal
        visible={selectedProofImage !== null}
        transparent
        animationType={reduceMotion ? 'none' : 'fade'}
        onRequestClose={() => setSelectedProofImage(null)}
      >
        <View style={styles.proofModalOverlay}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
            style={[styles.proofModalClose, { top: insets.top + spacing.md, right: gutter.marginRight + spacing.xl }]}
            onPress={() => setSelectedProofImage(null)}
          >
            <Icon name="close" size={24} color={colors.text} />
          </TouchableOpacity>
          {lastProofImageRef.current && (
            <ProofImage key={lastProofImageRef.current} uri={lastProofImageRef.current} style={styles.proofModalImage}
              label={t('settlementHistory.viewProof')} />
          )}
        </View>
      </Modal>
    </SanctuaryScreenShell>
  );
};
