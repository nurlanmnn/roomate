import React, { useMemo } from 'react';
import {
  Pressable,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { isSameDay } from 'date-fns';
import { AppText } from './AppText';
import { Avatar } from './ui/Avatar';
import { Icon } from './ui/Icon';
import { CheckCircle, RowIcon } from './ui/ListRow';
import type { ChoreRotation } from '../api/choresApi';
import {
  getChoreAssigneeAt,
  getChoreCompletionForDate,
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
  t: (key: string, params?: Record<string, string>) => string;
  colors: ThemeColors;
  /** One more line under the name, e.g. who is next. */
  detail?: string;
  onPress?: () => void;
  showDoneBy?: boolean;
  isLast?: boolean;
};

export const ChoreRotationRow: React.FC<ChoreRotationRowProps> = ({
  chore,
  user,
  referenceDate,
  onToggleComplete,
  onGiveTo,
  t,
  detail,
  onPress,
  showDoneBy = false,
  isLast = false,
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

  const subtitle = [
    isCompleted ? (showDoneBy ? t('chores.doneBy', { name: completedByName }) : t('chores.done')) : null,
    isOverdue ? t('chores.overdue') : null,
    detail,
  ].filter(Boolean).join(', ');

  return (
    <View style={styles.row}>
      <View style={[styles.line, !isLast && styles.separator]}>
        <View style={styles.main}>
          {isMyTurn ? (
            <CheckCircle
              checked={isCompleted}
              label={`${chore.name}, ${isCompleted ? t('chores.undo') : t('chores.markDone')}`}
              onPress={() => onToggleComplete(chore, referenceDate)}
            />
          ) : assignee ? (
            <Avatar userId={assignee._id} name={assignee.name} uri={memberData?.avatarUrl} size={24} />
          ) : <RowIcon name="repeat" />}
          <Pressable
            style={({ pressed }) => [styles.body, pressed && styles.pressed]}
            accessible
            accessibilityRole={onPress ? 'button' : undefined}
            disabled={!onPress}
            onPress={onPress}
          >
            <AppText style={[styles.name, isCompleted && styles.nameDone]}>{chore.name}</AppText>
            {subtitle ? <AppText style={styles.secondary}>{subtitle}</AppText> : null}
          </Pressable>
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
          {onPress ? <Icon name="chevron-right" size={18} color={colors.textTertiary} /> : null}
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
  body: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center' },
  pressed: { opacity: 0.55 },
  name: { fontSize: 17, lineHeight: 22, color: colors.text },
  nameDone: { textDecorationLine: 'line-through', color: colors.textSecondary },
  secondary: { fontSize: 14, lineHeight: 19, color: colors.textSecondary, marginTop: 2 },
  trailing: { maxWidth: '40%', flexShrink: 1, alignItems: 'flex-end' },
  assignee: { fontSize: 15, color: colors.textSecondary, textAlign: 'right' },
  action: { minHeight: 44, minWidth: 44, justifyContent: 'center', maxWidth: '100%' },
  actionText: { fontSize: 15, color: colors.primary, textAlign: 'right' },
});
