import { useFocusEffect } from '@react-navigation/native';
import { format, isThisYear, parseISO } from 'date-fns';
import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Expense, expensesApi, PairwiseBalance } from '../../api/expensesApi';
import { Settlement, settlementsApi } from '../../api/settlementsApi';
import { AppText } from '../../components/AppText';
import { ExpenseCard } from '../../components/ExpenseCard';
import { PaymentKind, PaymentSheet } from '../../components/Expenses/PaymentSheet';
import { ReportSheet } from '../../components/Household/ReportSheet';
import { LoadingSkeleton } from '../../components/LoadingSkeleton';
import { PrimaryButton } from '../../components/PrimaryButton';
import { ProofImage } from '../../components/ProofImage';
import { Amount } from '../../components/ui/Amount';
import { Avatar } from '../../components/ui/Avatar';
import { ListRow } from '../../components/ui/ListRow';
import { LoadFailed } from '../../components/ui/LoadFailed';
import { HeaderIconButton } from '../../components/ui/ScreenHeader';
import { useAuth } from '../../context/AuthContext';
import { useHousehold } from '../../context/HouseholdContext';
import { useLanguage } from '../../context/LanguageContext';
import { useReportPopup } from '../../hooks/useOpenPopups';
import { display, DISPLAY_MAX_FONT_SCALE, fontSizes, fontWeights, spacing, useThemeColors } from '../../theme';
import { expensesFullCacheKey, ExpensesFullSnapshot, fetchExpensesFullSnapshot } from '../../utils/balanceHistoryDataCache';
import { getDateFnsLocale, shortDatePattern } from '../../utils/dateLocales';
import { fetchAll } from '../../utils/fetchAll';
import { formatCurrency } from '../../utils/formatCurrency';
import { historyBetween, idOf, PersonEntry, personHistoryKey, rowsToSave } from '../../utils/personHistory';
import { dedupedFetch, DEFAULT_STALE_TIME_MS, getCached, invalidateCache, setCached } from '../../utils/queryCache';
import { useHouseholdCurrency } from '../../utils/useHouseholdCurrency';

const firstNameOf = (name: string) => name.trim().split(/\s+/)[0] || name;

/** You and one roommate: what is open, the one action that settles it, and how it came about. */
export const PersonScreen: React.FC<{ navigation: any; route: any }> = ({ navigation, route }) => {
  const otherId: string = route.params.userId;
  const { selectedHousehold } = useHousehold();
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const currency = useHouseholdCurrency();
  const dateLocale = useMemo(() => getDateFnsLocale(language), [language]);

  const householdId = selectedHousehold?._id ?? '';
  const myId = user?._id ?? '';
  const balancesKey = `settle-up:${householdId}:${myId}:balances`;
  const memberIds = selectedHousehold?.members.map((m) => m._id).join(',') ?? '';
  const paymentsKey = `settlements:${householdId}:all`;
  const [balances, setBalances] = useState<PairwiseBalance[] | undefined>(
    () => getCached<PairwiseBalance[]>(balancesKey) ?? route.params.balances
  );
  const [expenses, setExpenses] = useState<Expense[] | undefined>(
    () => getCached<ExpensesFullSnapshot>(expensesFullCacheKey(householdId))?.expenses
  );
  const [payments, setPayments] = useState<Settlement[] | undefined>(() => getCached<Settlement[]>(paymentsKey));
  const [savedHistory] = useState(() => getCached<PersonEntry[]>(personHistoryKey(householdId, otherId)));
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [sheet, setSheet] = useState<PaymentKind | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  useReportPopup(receipt !== null);
  const genRef = useRef(0);

  const load = useCallback(async () => {
    if (!householdId || !myId) return;
    const gen = ++genRef.current;
    const current = () => gen === genRef.current;
    const fresh = { staleTime: DEFAULT_STALE_TIME_MS };
    setFailed(false);
    // The balance shows as soon as it arrives; the history can take longer.
    const results = await Promise.allSettled([
      dedupedFetch(balancesKey, () => expensesApi.getBalances(householdId), fresh).then((b) => { if (current()) setBalances(b); }),
      dedupedFetch(expensesFullCacheKey(householdId), () => fetchExpensesFullSnapshot(householdId), fresh)
        .then((s) => { if (current()) setExpenses(s.expenses); return s.expenses; }),
      dedupedFetch(paymentsKey, () => fetchAll<Settlement>((page) =>
        settlementsApi.getSettlements(householdId, { ...page, includeProof: true })), fresh)
        .then((p) => { if (current()) setPayments(p); return p; }),
    ]);
    if (!current()) return;
    setFailed(results.some((r) => r.status === 'rejected'));
    const [, loadedExpenses, loadedPayments] = results;
    if (loadedExpenses.status === 'rejected' || loadedPayments.status === 'rejected') return;
    // One load covers everyone, so the next person opens at once too.
    for (const id of new Set([otherId, ...memberIds.split(',')])) {
      if (!id || id === myId) continue;
      setCached(personHistoryKey(householdId, id), rowsToSave(historyBetween(myId, id, loadedExpenses.value, loadedPayments.value)));
    }
  }, [householdId, myId, otherId, memberIds, balancesKey, paymentsKey]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => { genRef.current += 1; };
  }, [load]));

  /** Every screen that shows a balance is stale after a payment. */
  const reload = useCallback(() => {
    invalidateCache(`expenses:${householdId}`);
    invalidateCache(`home:dashboard:${householdId}`);
    invalidateCache(`settle-up:${householdId}`);
    invalidateCache(`settlements:${householdId}`);
    invalidateCache(`household:${householdId}:transaction-count`);
    return load();
  }, [householdId, load]);

  const history = useMemo(
    () => (expenses && payments ? historyBetween(myId, otherId, expenses, payments) : savedHistory),
    [expenses, payments, myId, otherId, savedHistory]
  );

  const member = selectedHousehold?.members.find((m) => m._id === otherId);
  // Someone who moved out is no longer a member, but their name is still on the shared expenses.
  const formerName = useMemo(
    () => (member ? undefined : expenses?.flatMap((e) => e.participants).find((p) => p._id === otherId)?.name),
    [member, expenses, otherId]
  );
  const name = member?.name ?? formerName ?? String(t('common.someone'));
  const firstName = firstNameOf(name);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable accessibilityRole="button" onPress={() => setReporting(true)} hitSlop={8} style={({ pressed }) => [styles.report, pressed && styles.pressed]}>
          <AppText style={[styles.quietText, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.3}>{t('report.action')}</AppText>
        </Pressable>
      ),
    });
  }, [navigation, t, colors.textSecondary]);

  const open = balances?.find((b) =>
    (b.fromUserId === myId && b.toUserId === otherId) || (b.fromUserId === otherId && b.toUserId === myId));
  const amount = open && open.amount >= 0.005 ? open.amount : 0;
  const owedToMe = open?.toUserId === myId;

  const editExpense = useCallback(
    (expense: Expense) => navigation.navigate('CreateExpense', { expense, mode: 'edit' }, { pop: true }),
    [navigation]
  );

  const shortDate = (iso: string) => {
    const date = parseISO(iso);
    return format(date, shortDatePattern(dateLocale, { year: !isThisYear(date) }), { locale: dateLocale });
  };

  const renderEntry = ({ item, index }: { item: PersonEntry; index: number }) => {
    if (item.kind === 'expense') {
      const creator = idOf(item.expense.createdBy) ?? idOf(item.expense.paidBy);
      return (
        <ExpenseCard
          plain
          expense={item.expense}
          pair={{ amount: item.amount, owedToMe: item.owedToMe, name: firstName }}
          canEdit={creator === myId}
          onEdit={editExpense}
        />
      );
    }
    const { settlement } = item;
    const proof = settlement.proofImageUrl;
    return (
      <ListRow
        title={t(item.iPaid ? 'settleUp.youPaidPerson' : 'settleUp.personPaidYou', { name: firstName })}
        subtitle={[settlement.method, shortDate(item.date), settlement.note].filter(Boolean).join(', ')}
        trailing={
          <View style={styles.trailing}>
            <Amount value={item.amount} currency={currency} size={17} weight="semibold" fit style={styles.fullWidth} />
            {proof ? <AppText style={[styles.receipt, { color: colors.primary }]}>{t('settleUp.viewReceipt')}</AppText> : null}
          </View>
        }
        separator={index < (history?.length ?? 0) - 1}
        onPress={proof ? () => setReceipt(proof) : undefined}
        accessibilityLabel={[
          t(item.iPaid ? 'settleUp.youPaidPerson' : 'settleUp.personPaidYou', { name: firstName }),
          formatCurrency(item.amount, currency), settlement.method, shortDate(item.date), settlement.note,
          proof ? t('settleUp.viewReceipt') : null,
        ].filter(Boolean).join(', ')}
      />
    );
  };

  const header = (
    <>
      <View style={styles.hero}>
        <Avatar userId={otherId} name={name} uri={member?.avatarUrl} size={72} resting={balances !== undefined && !amount} />
        {balances === undefined ? (
          failed ? null : (
            <View style={styles.heroText}>
              <LoadingSkeleton width={130} height={20} />
              <LoadingSkeleton width={200} height={52} style={{ marginTop: spacing.sm }} />
            </View>
          )
        ) : (
          <View style={styles.heroText} accessible accessibilityRole="header" accessibilityLiveRegion="polite">
            <AppText style={[styles.heroLabel, { color: colors.textSecondary }]}>
              {amount ? t(owedToMe ? 'home.owesYouPerson' : 'home.youOwePerson', { name }) : t('settleUp.youAndPerson', { name })}
            </AppText>
            {amount ? (
              <Amount value={amount} currency={currency} size={56} fit />
            ) : (
              <AppText style={[styles.heroSettled, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={DISPLAY_MAX_FONT_SCALE}>
                {t('home.settledHero')}
              </AppText>
            )}
          </View>
        )}
        {failed && history ? (
          <AppText accessibilityLiveRegion="polite" style={[styles.outdated, { color: colors.textSecondary }]}>{t('common.updateFailed')}</AppText>
        ) : null}
      </View>
      {amount ? (
        <View style={styles.actions}>
          <PrimaryButton
            title={t(owedToMe ? 'settleUp.personPaidMe' : 'settleUp.iPaidPerson', { name: firstName })}
            onPress={() => setSheet(owedToMe ? 'received' : 'paid')}
          />
          {owedToMe ? (
            <Pressable accessibilityRole="button" onPress={() => setSheet('forgive')} style={({ pressed }) => [styles.quiet, pressed && styles.pressed]}>
              <AppText style={[styles.quietText, { color: colors.primary }]}>{t('settleUp.forgiveDebt')}</AppText>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {history?.length ? (
        <AppText accessibilityRole="header" style={[styles.section, { color: colors.text }]}>{t('settleUp.betweenYou')}</AppText>
      ) : null}
    </>
  );

  return (
    <View style={[styles.fill, { backgroundColor: colors.canvas }]}>
      <FlatList
        data={history ?? []}
        keyExtractor={(entry) => `${entry.kind}-${entry.id}`}
        renderItem={renderEntry}
        ListHeaderComponent={header}
        ListEmptyComponent={
          failed && !history ? (
            <LoadFailed onRetry={() => { void load(); }} />
          ) : history ? (
            <AppText style={[styles.empty, { color: colors.textSecondary }]}>{t('settleUp.nothingBetweenYou', { name: firstName })}</AppText>
          ) : (
            <View style={styles.skeletons}>
              {[0, 1, 2].map((i) => <LoadingSkeleton key={i} width="100%" height={22} style={{ marginBottom: spacing.xxl }} />)}
            </View>
          )
        }
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.primary}
            onRefresh={() => { setRefreshing(true); void reload().finally(() => setRefreshing(false)); }}
          />
        }
      />

      <PaymentSheet
        kind={sheet}
        householdId={householdId}
        myId={myId}
        other={{ id: otherId, firstName }}
        owed={amount}
        currency={currency}
        onClose={() => setSheet(null)}
        onSettled={() => { void reload(); }}
      />

      <ReportSheet visible={reporting} householdId={householdId} person={{ id: otherId, firstName }} onClose={() => setReporting(false)} />

      <Modal visible={receipt !== null} animationType="fade" onRequestClose={() => setReceipt(null)}>
        <View style={[styles.fill, { backgroundColor: colors.canvas, paddingTop: insets.top + spacing.xs, paddingBottom: insets.bottom }]}>
          <View style={styles.receiptBar}>
            <HeaderIconButton icon="close" accessibilityLabel={t('common.close')} onPress={() => setReceipt(null)} />
          </View>
          {receipt ? <ProofImage key={receipt} uri={receipt} style={styles.fill} label={t('settleUp.viewReceipt')} /> : null}
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hero: { paddingHorizontal: spacing.xl, paddingTop: spacing.sm },
  heroText: { marginTop: spacing.md },
  heroLabel: { fontSize: 17, lineHeight: 22 },
  heroSettled: { fontSize: 44, lineHeight: 56, ...display.heavy, letterSpacing: -1 },
  outdated: { fontSize: fontSizes.md, marginTop: spacing.xs },
  actions: { paddingHorizontal: spacing.xl, paddingTop: spacing.lg },
  quiet: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  quietText: { fontSize: 17 },
  report: { minHeight: 44, justifyContent: 'center' },
  pressed: { opacity: 0.55 },
  section: { fontSize: 20, ...display.bold, letterSpacing: -0.2, paddingHorizontal: spacing.xl, paddingTop: spacing.xl, paddingBottom: spacing.xs },
  empty: { fontSize: fontSizes.md, paddingHorizontal: spacing.xl, paddingTop: spacing.xl },
  skeletons: { paddingHorizontal: spacing.xl, paddingTop: spacing.xxl },
  trailing: { alignItems: 'flex-end', flexShrink: 1, maxWidth: '45%' },
  fullWidth: { maxWidth: '100%' },
  receipt: { fontSize: 14, lineHeight: 19, marginTop: 2 },
  receiptBar: { alignItems: 'flex-end', paddingHorizontal: spacing.xl, paddingBottom: spacing.sm },
});
