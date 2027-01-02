import React from 'react';
import { Alert, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Expense } from '../api/expensesApi';
import { getExpenseCategoryLabel } from '../constants/expenseCategories';
import { useAuth } from '../context/AuthContext';
import { useHousehold } from '../context/HouseholdContext';
import { useLanguage } from '../context/LanguageContext';
import { fontSizes, fontWeights, radii, spacing, useThemeColors } from '../theme';
import { formatDate } from '../utils/dateHelpers';
import { getDateFnsLocale, shortDatePattern } from '../utils/dateLocales';
import { useHouseholdCurrency } from '../utils/useHouseholdCurrency';
import { AppText } from './AppText';
import { SwipeableRow } from './SwipeableRow';
import { Amount } from './ui/Amount';
import { formatCurrency } from '../utils/formatCurrency';
import { Avatar } from './ui/Avatar';
import { ListRow } from './ui/ListRow';
import { ReceiptLine } from './ui/Receipt';
import { format, isThisYear, parseISO } from 'date-fns';

interface ExpenseCardProps {
  expense: Expense;
  onDelete?: (expenseId: string) => void;
  onQuickSettle?: () => void;
  canDelete?: boolean;
  canEdit?: boolean;
  onEdit?: (expense: Expense) => void;
  /** A line of the month's receipt: who paid and when, and your share. */
  plain?: boolean;
  /** On one person's page: what this expense left open between the two of you. */
  pair?: { amount: number; owedToMe: boolean; name: string };
}

const ExpenseCardInner: React.FC<ExpenseCardProps> = ({
  expense,
  onDelete,
  onQuickSettle,
  canDelete = false,
  canEdit = false,
  onEdit,
  plain = false,
  pair,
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
  const { selectedHousehold } = useHousehold();
  const paidByAvatar = selectedHousehold?.members.find((m) => m._id === paidById)?.avatarUrl;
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

  const onPaper = plain && !pair;
  const styles = React.useMemo(() => StyleSheet.create({
    card: {
      backgroundColor: onPaper ? colors.paper : colors.canvas,
    },
    trailingAmounts: {
      alignItems: 'flex-end',
      flexShrink: 1,
      maxWidth: '50%',
    },
    effectText: {
      fontSize: 14,
      lineHeight: 19,
      textAlign: 'right',
      marginTop: 2,
    },
    details: {
      marginHorizontal: onPaper ? 22 : spacing.xl,
      paddingBottom: spacing.md,
      borderBottomWidth: onPaper ? 0 : StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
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
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
      borderRadius: radii.pill,
      backgroundColor: colors.dangerSoft,
    },
    editButton: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
      borderRadius: radii.pill,
      backgroundColor: colors.tint,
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
  }), [colors, onPaper]);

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

  // The Money list is grouped by month; a person's page is not, so the date carries it.
  const date = parseISO(expense.date);
  const rowDate = format(date, pair ? shortDatePattern(dateLocale, { year: !isThisYear(date) }) : 'EEE d', { locale: dateLocale });

  // Paying for something you have no part in is a share of zero, not "not involved".
  const showsShare = myShare >= 0.005 || (!!paidById && paidById === user?._id);
  const paidLine = paidById && paidById === user?._id
    ? t('home.youPaid', { amount: formatCurrency(expense.totalAmount, currency) })
    : t('home.personPaid', { name: paidByName, amount: formatCurrency(expense.totalAmount, currency) });

  return (
    <SwipeableRow
      onSwipeLeft={canDelete && onDelete ? handleDelete : undefined}
      onSwipeRight={onQuickSettle}
      leftActionLabel={t('common.delete')}
      rightActionLabel={t('expenses.settleUp')}
      leftActionIcon="trash"
      rightActionIcon="money"
    >
      <View style={styles.card}>
        {onPaper ? (
          <ReceiptLine
            padded
            label={expense.description}
            note={`${paidLine}, ${rowDate}`}
            value={myShare}
            currency={currency}
            text={showsShare ? undefined : t('expenses.notInvolved')}
            onPress={() => setExpanded((v) => !v)}
            expanded={expanded}
            accessibilityLabel={`${expense.description}, ${paidLine}, ${rowDate}, ${showsShare ? `${t('home.yourShare')} ${formatCurrency(myShare, currency)}` : t('expenses.notInvolved')}`}
          />
        ) : pair ? (
          <ListRow
            title={expense.description}
            subtitle={`${paidLine}, ${rowDate}`}
            separator={!expanded}
            trailing={<Amount value={pair.amount} currency={currency} size={17} weight="semibold" direction={pair.owedToMe ? 'owed' : 'owe'} fit style={{ maxWidth: '45%' }} />}
            onPress={() => setExpanded((v) => !v)}
            accessibilityLabel={`${expense.description}, ${paidLine}, ${t(pair.owedToMe ? 'home.owesYouLine' : 'home.youOweLine', { name: pair.name, amount: formatCurrency(pair.amount, currency) })}`}
            accessibilityState={{ expanded }}
          />
        ) : (
          <ListRow
            leading={<Avatar name={paidByName} uri={paidByAvatar} size={36} />}
            title={expense.description}
            subtitle={`${t('expenses.paidBy')} ${paidByName}`}
            separator={!expanded}
            trailing={
              <View style={styles.trailingAmounts}>
                <Amount value={expense.totalAmount} currency={currency} size={17} weight="semibold" fit style={{ maxWidth: '100%' }} />
                {effect ? <AppText style={[styles.effectText, { color: effect.color }]}>{effect.text}</AppText> : null}
              </View>
            }
            onPress={() => setExpanded((v) => !v)}
            accessibilityLabel={`${expense.description}, ${t('expenses.paidBy')} ${paidByName}, ${formatCurrency(expense.totalAmount, currency)}${effect ? `, ${effect.text}` : ''}`}
            accessibilityState={{ expanded }}
          />
        )}
        {expanded ? (
          <View style={styles.details}>
            <AppText style={styles.detailLine}>
              {[
                expense.category ? getExpenseCategoryLabel(t, expense.category) : null,
                formatDate(expense.date, dateLocale, relativeDayLabels),
                t('expenses.splitAmong', { count: expense.participants.length }),
              ]
                .filter(Boolean)
                .join(', ')}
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
