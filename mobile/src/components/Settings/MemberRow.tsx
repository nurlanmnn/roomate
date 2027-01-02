import React from 'react';
import { View, StyleSheet, Pressable, ActivityIndicator } from 'react-native';
import { Icon } from '../ui/Icon';
import { AppText } from '../AppText';
import { Avatar } from '../ui/Avatar';
import { useLanguage } from '../../context/LanguageContext';
import { useThemeColors, fontWeights, spacing } from '../../theme';

interface MemberRowProps {
  userId: string;
  name: string;
  email: string;
  avatarUrl?: string;
  role: 'owner' | 'member';
  roleLabel: string;
  /** Being removed or made owner. */
  busy?: boolean;
  /** Opens what the owner can do with this member. */
  onManage?: () => void;
  isLast?: boolean;
}

export const MemberRow: React.FC<MemberRowProps> = ({
  userId,
  name,
  email,
  avatarUrl,
  role,
  roleLabel,
  busy,
  onManage,
}) => {
  const colors = useThemeColors();
  const { t } = useLanguage();

  return (
    <View style={styles.row}>
      <Avatar userId={userId} name={name} uri={avatarUrl} size={40} />
      <View style={styles.meta}>
        <AppText style={[styles.name, { color: colors.text }]}>{name}</AppText>
        <AppText style={[styles.email, { color: colors.textSecondary }]}>{email}</AppText>
      </View>
      {role === 'owner' ? (
        <AppText style={[styles.role, { color: colors.textSecondary }]}>{roleLabel}</AppText>
      ) : null}
      {onManage ? (
        <Pressable
          onPress={onManage}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={`${t('householdSettingsScreen.manageMember')}: ${name}`}
          accessibilityState={{ disabled: Boolean(busy), busy: Boolean(busy) }}
          style={({ pressed }) => [styles.manage, pressed && styles.pressed]}
        >
          {busy ? (
            <ActivityIndicator size="small" color={colors.textSecondary} />
          ) : (
            <Icon name="more" size={22} color={colors.textSecondary} />
          )}
        </Pressable>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  meta: {
    flex: 1,
    minWidth: 0,
    gap: spacing.xxs,
  },
  name: {
    fontSize: 17,
    fontWeight: fontWeights.semibold,
  },
  email: {
    fontSize: 14,
  },
  role: {
    fontSize: 15,
    flexShrink: 1,
  },
  manage: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
});
