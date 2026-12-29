import React, { useMemo } from 'react';
import {
  StyleSheet,
  TouchableOpacity,
  View,
  type ViewStyle,
} from 'react-native';
import { isSameDay } from 'date-fns';
import type { Locale } from 'date-fns';
import { AppText } from './AppText';
import { Avatar } from './ui/Avatar';
import { CheckCircle, RowIcon } from './ui/ListRow';
import type { ChoreRotation } from '../api/choresApi';
import {
  getChoreAssigneeAt,
  getChoreCompletionForDate,
  getChorePeriodBounds,
  formatChorePeriodRange,
  isChorePeriodOverdue,
} from '../utils/choreSchedule';
import { useThemeColors, spacing } from '../theme';
import type { getColors } from '../theme/colors';

export type ThemeColors = ReturnType<typeof getColors>;

export type ChoreRotationRowProps = {
  chore: ChoreRotation;
  user: { _id: string } | null;
  referenceDate: Date;
  onToggleComplete: (chore: ChoreRotation, forDate: Date) => void;
  onGiveTo?: (chore: ChoreRotation, referenceDate: Date) => void;
  dateFnsLocale?: Locale;
  t: (key: string, params?: Record<string, string>) => string;
  colors: ThemeColors;
  showPeriodRange?: boolean;
  showFrequency?: boolean;
  showDoneBy?: boolean;
  variant?: 'full' | 'compact';
  isLast?: boolean;
  style?: ViewStyle;
};

export const ChoreRotationRow: React.FC<ChoreRotationRowProps> = ({
  chore,
  user,
  referenceDate,
  onToggleComplete,
  onGiveTo,
  dateFnsLocale,
  t,
  showPeriodRange = false,
  showFrequency = false,
  showDoneBy = false,
  isLast = false,
  style,
}) => {
  const colors = useThemeColors();
  const styles = useMemo(() => createRowStyles(colors), [colors]);

  const assignee =
    getChoreAssigneeAt(chore, referenceDate) ??
    (isSameDay(referenceDate, new Date()) ? chore.currentAssignee : null);
  const completion = getChoreCompletionForDate(chore, referenceDate);
  const isCompleted = completion !== null;
  const isOverdue = isChorePeriodOverdue(chore, referenceDate) && !isCompleted;
  const isMyTurn = !!user && assignee?._id === user._id;

  const bounds = showPeriodRange ? getChorePeriodBounds(chore, referenceDate) : null;
  const periodLabel =
    bounds && showPeriodRange
      ? t('chores.periodRange', {
        range: formatChorePeriodRange(bounds.start, bounds.end, dateFnsLocale),
      })
      : null;

  const memberData = assignee
    ? chore.rotationOrder.find((m) => m._id === assignee._id)
    : null;

  const completedByMember = completion
    ? chore.rotationOrder.find((m) => m._id === completion.completedBy)
    : null;
  const completedByName = completedByMember?.name ?? t('chores.noAssignee');

  const assigneeText = isMyTurn
    ? t('chores.yourTurn')
    : assignee?.name ?? t('chores.noAssignee');

  const frequencyText =
    chore.frequency === 'biweekly' ? t('chores.biweekly') : t('chores.weekly');

  const subtitle = [
    isCompleted ? (showDoneBy ? t('chores.doneBy', { name: completedByName }) : t('chores.done')) : null,
    isOverdue ? t('chores.overdue') : null,
    periodLabel,
    showFrequency ? frequencyText : null,
  ].filter(Boolean).join(' · ');

  return (
    <View style={[styles.row, style]}>
      <View style={[styles.line, !isLast && styles.separator]}>
        <View style={styles.main}>
          {isMyTurn ? (
            <CheckCircle
              checked={isCompleted}
              label={`${chore.name}, ${isCompleted ? t('chores.undo') : t('chores.markDone')}`}
              onPress={() => onToggleComplete(chore, referenceDate)}
            />
          ) : assignee ? (
            <Avatar name={assignee.name} uri={memberData?.avatarUrl} size={24} />
          ) : <RowIcon name="repeat-outline" />}
          <View style={styles.body} accessible>
            <AppText style={[styles.name, isCompleted && styles.nameDone]}>{chore.name}</AppText>
            {subtitle ? <AppText style={styles.secondary}>{subtitle}</AppText> : null}
          </View>
          <View style={styles.trailing}>
            <AppText style={styles.assignee}>{assigneeText}</AppText>
            {isMyTurn && !isCompleted && onGiveTo ? (
              <TouchableOpacity
                onPress={() => onGiveTo(chore, referenceDate)}
                accessibilityRole="button"
                accessibilityLabel={`${chore.name}, ${t('chores.giveTo')}`}
                activeOpacity={0.7}
                style={styles.action}
              >
                <AppText style={styles.actionText}>{t('chores.giveTo')}</AppText>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
};

const createRowStyles = (colors: ThemeColors) => StyleSheet.create({
  row: { paddingHorizontal: spacing.xl },
  line: { minHeight: 60, paddingVertical: 10 },
  separator: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  main: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 44 },
  body: { flex: 1, minWidth: 0 },
  name: { fontSize: 17, lineHeight: 22, color: colors.text },
  nameDone: { textDecorationLine: 'line-through', color: colors.textSecondary },
  secondary: { fontSize: 14, lineHeight: 19, color: colors.textSecondary, marginTop: 2 },
  trailing: { maxWidth: '40%', flexShrink: 1, alignItems: 'flex-end' },
  assignee: { fontSize: 15, color: colors.textSecondary, textAlign: 'right' },
  action: { minHeight: 44, minWidth: 44, justifyContent: 'center', maxWidth: '100%' },
  actionText: { fontSize: 15, color: colors.primary, textAlign: 'right' },
});
