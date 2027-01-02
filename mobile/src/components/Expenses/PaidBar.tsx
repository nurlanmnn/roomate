import React from 'react';
import { StyleSheet, View } from 'react-native';
import { spacing } from '../../theme';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { usePersonColor } from '../../hooks/usePersonColor';
import { formatCurrency } from '../../utils/formatCurrency';

type PaidBarProps = {
  paid?: Array<{ userId: string; amount: number }>;
  nameOf: (userId: string) => string;
  currency?: string | null;
};

/** Who paid for the month, as one bar in everyone's colours. The rows below say it in words. */
export const PaidBar: React.FC<PaidBarProps> = ({ paid, nameOf, currency }) => {
  const { user } = useAuth();
  const { t } = useLanguage();
  const colorOf = usePersonColor();
  const parts = (paid ?? []).filter((p) => p.amount >= 0.005);
  if (!parts.length) return null;
  const total = parts.reduce((sum, p) => sum + p.amount, 0);
  const spoken = parts.map(({ userId, amount }) => userId === user?._id
    ? t('home.youPaid', { amount: formatCurrency(amount, currency) })
    : t('home.personPaid', { name: nameOf(userId), amount: formatCurrency(amount, currency) }));
  return (
    <View style={styles.bar} accessible accessibilityRole="image" accessibilityLabel={spoken.join(', ')}>
      {parts.map(({ userId, amount }) => (
        <View key={userId} style={[styles.part, { flexGrow: amount / total, backgroundColor: colorOf(userId).fill }]} />
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', gap: 3, height: 14, marginHorizontal: spacing.xl, marginTop: spacing.xs, marginBottom: spacing.sm },
  // Even the smallest part stays a dot.
  part: { flexBasis: 0, minWidth: 14, height: 14, borderRadius: 7 },
});
