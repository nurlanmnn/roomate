import React from 'react';
import { Alert, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Expense } from '../api/expensesApi';
import { getCategoryById, getCategoryByName, getExpenseCategoryLabel } from '../constants/expenseCategories';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { fontSizes, fontWeights, radii, spacing, useThemeColors } from '../theme';
import { formatDate } from '../utils/dateHelpers';
import { getDateFnsLocale } from '../utils/dateLocales';
import { useHouseholdCurrency } from '../utils/useHouseholdCurrency';
import { AppText } from './AppText';
import { SwipeableRow } from './SwipeableRow';
import { Amount } from './ui/Amount';
import { Ionicons } from '@expo/vector-icons';
import { formatCurrency } from '../utils/formatCurrency';
import { GroupRow } from './ui/Group';
import { ListRow } from './ui/ListRow';
import { format, parseISO } from 'date-fns';

interface ExpenseCardProps {
  expense: Expense;
  onDelete?: (expenseId: string) => void;
  onQuickSettle?: () => void;
  canDelete?: boolean;
  canEdit?: boolean;
  onEdit?: (expense: Expense) => void;
  /** Quiet-list row: who paid and when on the left, your share on the right. */
  plain?: boolean;
}

const ExpenseCardInner: React.FC<ExpenseCardProps> = ({
  expense,
  onDelete,
  onQuickSettle,
  canDelete = false,
  canEdit = false,
  onEdit,
  plain = false,
}) => {
  const colors = useThemeColors();
  const { user } = useAuth();
  const [expanded, setExpanded] = React.useState(false);
  const { t, language } = useLanguage();
  const dateLocale = React.useMemo(() => getDateFnsLocale(language), [language]);
  const relativeDayLabels = React.useMemo(
    () => ({
      today: t('time.today'),
      yesterday: t('time.yesterday'),
      tomorrow: t('time.tomorrow'),
    }),
    [t]
  );
  const currency = useHouseholdCurrency();
  const paidById = typeof expense.paidBy === 'string' ? expense.paidBy : expense.paidBy?._id;
  const paidByName =
    (typeof expense.paidBy === 'object' ? expense.paidBy?.name : undefined) || t('common.someone');
  const myShare = expense.shares?.find((share) => share.userId === user?._id)?.amount ?? 0;
  const effect = (() => {
    if (!user) return null;
    const roundAmount = (amount: number) => Math.round((amount + Number.EPSILON) * 100) / 100;
    if (paidById === user._id) {
      const lent = expense.totalAmount - myShare;
      // Ignore differences smaller than half a cent before rounding for display.
      return lent >= 0.005
        ? {
            text: t('expenses.youLentAmount', { amount: formatCurrency(roundAmount(lent), currency) }),
            color: colors.owed,
          }
        : null;
    }
    return myShare >= 0.005
      ? {
          text: t('expenses.youOweAmount', { amount: formatCurrency(roundAmount(myShare), currency) }),
          color: colors.owe,
        }
      : { text: t('expenses.notInvolved'), color: colors.textTertiary };
  })();
  const shareBreakdown = React.useMemo(() => {
    if (!expense.shares?.length) return [];
    const memberNameById = new Map(
      (expense.participants || []).map((participant) => [participant._id, participant.name] as const)
    );
    return expense.shares
      .map((share) => {
        const name = memberNameById.get(share.userId) || '—';
        return { name, amount: share.amount, userId: share.userId };
      });
  }, [expense.shares, expense.participants, currency, t]);

  const styles = React.useMemo(() => StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      paddingVertical: spacing.xs,
      borderRadius: 0,

      borderWidth: 0,
      borderColor: colors.border,

    },
    trailingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      flexShrink: 1,
      minWidth: 0,
      maxWidth: '100%',
    },
    trailingAmounts: {
      alignItems: 'flex-end',
      flexShrink: 1,
      minWidth: 0,
      maxWidth: '100%',
    },
    effectText: {
      fontSize: fontSizes.xs,
      fontWeight: fontWeights.semibold,
      textAlign: 'right',
      maxWidth: '100%',
      marginTop: spacing.xxs,
    },
    details: {
      paddingHorizontal: spacing.md,
      paddingBottom: spacing.sm,
    },
    detailLine: {
      fontSize: fontSizes.sm,
      color: colors.textSecondary,
    },
    shareRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.xxs,
    },
    shareName: {
      flex: 1,
      color: colors.textSecondary,
      fontSize: fontSizes.sm,
    },
    actionsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: spacing.xs,
      marginTop: spacing.sm,
    },
    deleteButton: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radii.sm,
      backgroundColor: colors.dangerSoft,
    },
    editButton: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radii.sm,
      backgroundColor: colors.surfaceAlt,
    },
    deleteText: {
      fontSize: fontSizes.sm,
      color: colors.danger,
      fontWeight: fontWeights.semibold,
    },
    editText: {
      fontSize: fontSizes.sm,
      color: colors.text,
      fontWeight: fontWeights.semibold,
    },
    breakdownWrap: {
      marginTop: spacing.sm,
      paddingTop: spacing.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.borderLight,
    },
    breakdownLabel: {
      fontSize: fontSizes.xs,
      color: colors.textTertiary,
      marginBottom: spacing.xxs,
    },
  }), [colors]);

  const handleDelete = () => {
    Alert.alert(
      t('expenses.deleteExpense'),
      t('alerts.deleteExpenseConfirm', { description: expense.description }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: () => onDelete?.(expense._id),
        },
      ]
    );
  };

  // Paying for something you have no part in is a share of zero, not "not involved".
  const showsShare = myShare >= 0.005 || (!!paidById && paidById === user?._id);
  const paidLine = paidById && paidById === user?._id
    ? t('home.youPaid', { amount: formatCurrency(expense.totalAmount, currency) })
    : t('home.personPaid', { name: paidByName, amount: formatCurrency(expense.totalAmount, currency) });
  const category = getCategoryById(expense.category ?? '') ?? getCategoryByName(expense.category ?? '');

  return (
    <SwipeableRow
      onSwipeLeft={canDelete && onDelete ? handleDelete : undefined}
      onSwipeRight={onQuickSettle}
      leftActionLabel={t('common.delete')}
      rightActionLabel={t('expenses.settleUp')}
      leftActionIcon="trash-outline"
      rightActionIcon="cash-outline"
    >
      <View style={[styles.card, plain && { backgroundColor: colors.canvas, paddingVertical: 0 }]}>
        {plain ? (
          <ListRow
            title={expense.description}
            subtitle={`${paidLine}, ${format(parseISO(expense.date), 'EEE d', { locale: dateLocale })}`}
            separator={!expanded}
            trailing={
              showsShare ? (
                <Amount value={myShare} currency={currency} size={17} weight="semibold" plain fit style={{ maxWidth: '45%' }} />
              ) : (
                <AppText style={{ fontSize: fontSizes.sm, color: colors.textSecondary }}>{t('expenses.notInvolved')}</AppText>
              )
            }
            onPress={() => setExpanded((v) => !v)}
            accessibilityLabel={`${expense.description}, ${paidLine}${showsShare ? `, ${t('home.yourShare')} ${formatCurrency(myShare, currency)}` : `, ${t('expenses.notInvolved')}`}`}
            accessibilityState={{ expanded }}
          />
        ) : (
        <GroupRow
          title={expense.description}
          subtitle={`${t('expenses.paidBy')} ${paidByName}`}
          icon={category?.icon ?? 'receipt-outline'}
          trailing={
            <View style={styles.trailingRow}>
              <View style={styles.trailingAmounts}>
                <Amount value={expense.totalAmount} currency={currency} size={20} fit style={{ maxWidth: '100%' }} />
                {effect ? (
                  <AppText style={[styles.effectText, { color: effect.color }]} numberOfLines={1}>
                    {effect.text}
                  </AppText>
                ) : null}
              </View>
              <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textTertiary} />
            </View>
          }
          onPress={() => setExpanded((v) => !v)}
          accessibilityLabel={`${expense.description}, ${t('expenses.paidBy')} ${paidByName}, ${formatCurrency(expense.totalAmount, currency)}${effect ? `, ${effect.text}` : ''}`}
          accessibilityState={{ expanded }}
        />
        )}
        {expanded ? (
          <View style={[styles.details, plain && { marginHorizontal: spacing.xl, paddingHorizontal: 0, paddingBottom: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}>
            <AppText style={styles.detailLine}>
              {[
                expense.category ? getExpenseCategoryLabel(t, expense.category) : null,
                formatDate(expense.date, dateLocale, relativeDayLabels),
                t('expenses.splitAmong', { count: expense.participants.length }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </AppText>
            {shareBreakdown.length > 0 ? (
              <View style={styles.breakdownWrap}>
                <AppText style={styles.breakdownLabel}>{t('expenses.shareBreakdown')}</AppText>
                {shareBreakdown.map((share, index) => (
                  <View key={`${share.userId}-${index}`} style={styles.shareRow}>
                    <AppText style={styles.shareName}>{share.name}</AppText>
                    <Amount value={share.amount} currency={currency} size={16} weight="semibold" fit style={{ maxWidth: '50%' }} />
                  </View>
                ))}
              </View>
            ) : null}
            {(canEdit || canDelete || onQuickSettle) && (
              <View style={styles.actionsRow}>
                {onQuickSettle && (
                  <TouchableOpacity accessibilityRole="button" onPress={onQuickSettle} style={styles.editButton}>
                    <AppText style={[styles.editText, { color: colors.primary }]}>{t('expenses.settleUp')}</AppText>
                  </TouchableOpacity>
                )}
                {canEdit && onEdit && (
                  <TouchableOpacity accessibilityRole="button" onPress={() => onEdit(expense)} style={styles.editButton}>
                    <AppText style={styles.editText}>{t('common.edit')}</AppText>
                  </TouchableOpacity>
                )}
                {canDelete && onDelete && (
                  <TouchableOpacity accessibilityRole="button" onPress={handleDelete} style={styles.deleteButton}>
                    <AppText style={styles.deleteText}>{t('common.delete')}</AppText>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </View>
        ) : null}
      </View>
    </SwipeableRow>
  );
};

/**
 * Memoized so that re-renders of the parent `FlatList` (e.g. a filter
 * keystroke) don't re-render every card — only the ones whose props actually
 * change. Callbacks passed in must be stable (wrap with `useCallback`).
 */
export const ExpenseCard = React.memo(ExpenseCardInner);
