import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { expensesApi, PairwiseBalance } from '../../api/expensesApi';
import { LoadingSkeleton } from '../../components/LoadingSkeleton';
import { AppText } from '../../components/AppText';
import { Paper, ReceiptCut, ReceiptLine } from '../../components/ui/Receipt';
import { Avatar } from '../../components/ui/Avatar';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon } from '../../components/ui/Icon';
import { ListRow } from '../../components/ui/ListRow';
import { LoadFailed } from '../../components/ui/LoadFailed';
import { useAuth } from '../../context/AuthContext';
import { useHousehold } from '../../context/HouseholdContext';
import { useLanguage } from '../../context/LanguageContext';
import { display, spacing, useThemeColors } from '../../theme';
import { formatCurrency } from '../../utils/formatCurrency';
import { dedupedFetch, getCached } from '../../utils/queryCache';
import { useHouseholdCurrency } from '../../utils/useHouseholdCurrency';
import { usePageLayout } from '../../hooks/usePageLayout';

/** Pick who to settle with. The settling itself happens on that person's page. */
export const SettleUpScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { selectedHousehold } = useHousehold();
  const { user } = useAuth();
  const { t } = useLanguage();
  const colors = useThemeColors();
  const { column } = usePageLayout();
  const currency = useHouseholdCurrency();
  const householdId = selectedHousehold?._id ?? '';
  const myId = user?._id ?? '';
  const key = `settle-up:${householdId}:${myId}:balances`;
  const [balances, setBalances] = useState<PairwiseBalance[] | undefined>(() => getCached<PairwiseBalance[]>(key));
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const genRef = useRef(0);

  const load = useCallback(async () => {
    if (!householdId || !myId) return;
    const gen = ++genRef.current;
    setFailed(false);
    try {
      const data = await dedupedFetch(key, () => expensesApi.getBalances(householdId));
      if (gen === genRef.current) setBalances(data);
    } catch (error) {
      if (__DEV__) console.error('Failed to load balances:', error);
      if (gen === genRef.current) setFailed(true);
    }
  }, [householdId, myId, key]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => { genRef.current += 1; };
  }, [load]));

  const open = (balances ?? []).filter((b) => b.amount >= 0.005).sort((a, b) => b.amount - a.amount);
  const sections = [
    { title: t('home.youOwe'), line: 'home.youOweLine', rows: open.filter((b) => b.fromUserId === myId).map((b) => ({ id: b.toUserId, amount: b.amount })) },
    { title: t('home.youAreOwed'), line: 'home.owesYouLine', rows: open.filter((b) => b.toUserId === myId).map((b) => ({ id: b.fromUserId, amount: b.amount })) },
  ].filter((s) => s.rows.length > 0);

  return (
    <ScrollView
      style={[styles.fill, { backgroundColor: colors.canvas }]}
      contentContainerStyle={[styles.content, column]}
      contentInsetAdjustmentBehavior="automatic"
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl refreshing={refreshing} tintColor={colors.primary}
          onRefresh={() => { setRefreshing(true); void load().finally(() => setRefreshing(false)); }} />
      }
    >
      {balances === undefined ? (
        failed ? <LoadFailed onRetry={() => { void load(); }} /> : (
          <View style={styles.skeletons}>
            {[0, 1, 2].map((i) => <LoadingSkeleton key={i} width="100%" height={22} style={{ marginBottom: spacing.xxl }} />)}
          </View>
        )
      ) : sections.length === 0 ? (
        <EmptyState icon="check-circle" title={t('home.allSettled')} message={t('settleUp.noBalances')} variant="minimal" />
      ) : sections.map((section) => (
        <View key={section.title} style={styles.section}>
          <Paper>
            <AppText accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{section.title}</AppText>
            <ReceiptCut />
            {section.rows.map((row) => {
              const member = selectedHousehold?.members.find((m) => m._id === row.id);
              const name = member?.name ?? String(t('common.someone'));
              return (
                <ReceiptLine
                  key={row.id}
                  leading={<Avatar name={name} uri={member?.avatarUrl} size={36} />}
                  label={name}
                  value={row.amount}
                  currency={currency}
                  onPress={() => navigation.navigate('Person', { userId: row.id, balances }, { pop: true })}
                  accessibilityLabel={t(section.line, { name, amount: formatCurrency(row.amount, currency) })}
                />
              );
            })}
          </Paper>
        </View>
      ))}
      <View style={styles.history}>
        <ListRow leading={<Icon name="clock" color={colors.textSecondary} />} title={t('expenses.settlementHistory')} chevron separator={false}
          onPress={() => navigation.navigate('SettlementHistory', undefined, { pop: true })} />
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingBottom: spacing.xxl },
  skeletons: { paddingHorizontal: spacing.xl, paddingTop: spacing.xl },
  section: { marginTop: spacing.md },
  title: { fontSize: 24, lineHeight: 31, ...display.heavy, letterSpacing: -0.4 },
  history: { marginTop: spacing.xl },
});
