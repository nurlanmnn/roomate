import React from 'react';
import { AccessibilityState, Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../AppText';
import { PressableScale } from './PressableScale';
import { Icon, IconName } from './Icon';
import { fontWeights, spacing, useThemeColors } from '../../theme';

type ListRowProps = {
  title: string;
  subtitle?: string;
  /** Short secondary text on the right ("Your turn", "5 to buy"). */
  value?: string;
  leading?: React.ReactNode;
  /** A control of its own at the start of the row, kept outside the row's press so VoiceOver can reach it. */
  control?: React.ReactNode;
  /** Replaces `value`. */
  trailing?: React.ReactNode;
  /** The row opens a page of its own. */
  chevron?: boolean;
  muted?: boolean;
  /** Hairline under the row. Off for the last row of a run. */
  separator?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityState?: AccessibilityState;
};

/** A row of a quiet list: set straight on the ground, no box, one hairline. */
export const ListRow: React.FC<ListRowProps> = ({
  title, subtitle, value, leading, control, trailing, chevron, muted, separator = true, onPress, accessibilityLabel, accessibilityState,
}) => {
  const colors = useThemeColors();
  const line = { borderBottomColor: `${colors.textTertiary}4D`, borderBottomWidth: separator ? StyleSheet.hairlineWidth : 0 };
  const label = accessibilityLabel ?? [title, subtitle, value].filter(Boolean).join(', ');
  const body = (
    <View style={[styles.row, control ? styles.grow : line]}>
      {leading}
      <View style={styles.text}>
        <AppText style={[styles.title, { color: muted ? colors.textSecondary : colors.text }]} numberOfLines={3}>{title}</AppText>
        {subtitle ? <AppText style={[styles.subtitle, { color: colors.textSecondary }]}>{subtitle}</AppText> : null}
      </View>
      {trailing ?? (value ? <AppText style={[styles.value, { color: colors.textSecondary }]}>{value}</AppText> : null)}
      {chevron ? <Icon name="chevron-right" size={16} color={colors.textTertiary} /> : null}
    </View>
  );
  if (!onPress) return <View style={styles.pad} accessible accessibilityLabel={accessibilityLabel ?? (trailing ? undefined : label)}>{body}</View>;
  const pressable = (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={accessibilityState}
      style={({ pressed }) => [control ? styles.grow : styles.pad, pressed && styles.pressed]}
    >
      {body}
    </Pressable>
  );
  if (!control) return pressable;
  return (
    <View style={styles.pad}>
      <View style={[styles.controlRow, line]}>
        {control}
        {pressable}
      </View>
    </View>
  );
};

/** The round tick at the start of something to be done. */
export const CheckCircle: React.FC<{ checked: boolean; onPress: () => void; label: string }> = ({ checked, onPress, label }) => {
  const colors = useThemeColors();
  return (
    <PressableScale
      onPress={onPress}
      hitSlop={12}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      style={[styles.circle, { borderColor: checked ? colors.primary : colors.textTertiary, backgroundColor: checked ? colors.primary : 'transparent' }]}
    >
      {checked ? <Icon name="check" size={16} color={colors.onPrimary} /> : null}
    </PressableScale>
  );
};

/** Leading outline icon, in the same column as `CheckCircle`. */
export const RowIcon: React.FC<{ name: IconName }> = ({ name }) => {
  const colors = useThemeColors();
  return (
    <View style={styles.icon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Icon name={name} size={22} color={colors.textSecondary} />
    </View>
  );
};

const styles = StyleSheet.create({
  pad: { paddingHorizontal: spacing.xl },
  pressed: { opacity: 0.55 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: 10 },
  controlRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  grow: { flex: 1 },
  text: { flex: 1, minWidth: 0 },
  title: { fontSize: 17, lineHeight: 22 },
  subtitle: { fontSize: 14, lineHeight: 19, marginTop: 2 },
  value: { fontSize: 15, textAlign: 'right', flexShrink: 1, maxWidth: '45%', fontWeight: fontWeights.regular },
  circle: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.8, alignItems: 'center', justifyContent: 'center' },
  icon: { width: 24, alignItems: 'center' },
});
