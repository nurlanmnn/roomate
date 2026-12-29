import React from 'react';
import { View, StyleSheet } from 'react-native';
import { AppText } from '../AppText';
import { Icon, IconName } from './Icon';
import { useThemeColors, fontSizes, fontWeights, spacing, lineHeights } from '../../theme';
import { PrimaryButton } from '../PrimaryButton';

interface EmptyStateProps {
  icon?: IconName;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  variant?: 'default' | 'minimal';
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon = 'document',
  title,
  message,
  actionLabel,
  onAction,
  variant = 'default',
}) => {
  const colors = useThemeColors();
  const styles = React.useMemo(() => StyleSheet.create({
    container: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.xxxl,
      paddingHorizontal: spacing.xl,
    },
    minimalContainer: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.xxl,
      paddingHorizontal: spacing.xl,
    },
    iconContainer: {
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: colors.tint,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.lg,
    },
    title: {
      fontSize: fontSizes.xl,
      fontWeight: fontWeights.bold,
      color: colors.text,
      marginBottom: spacing.sm,
      textAlign: 'center',
      lineHeight: lineHeights.xl,
    },
    minimalTitle: {
      fontSize: fontSizes.lg,
      fontWeight: fontWeights.semibold,
      color: colors.text,
      marginTop: spacing.md,
      marginBottom: spacing.xs,
      textAlign: 'center',
    },
    message: {
      fontSize: fontSizes.md,
      color: colors.textSecondary,
      textAlign: 'center',
      lineHeight: lineHeights.md,
      marginBottom: spacing.lg,
      paddingHorizontal: spacing.md,
    },
    minimalMessage: {
      fontSize: 16,
      color: colors.textSecondary,
      textAlign: 'center',
      lineHeight: 22,
      paddingHorizontal: spacing.xs,
    },
    actionContainer: {
      width: '100%',
      maxWidth: 280,
      marginTop: spacing.md,
    },
  }), [colors]);

  if (variant === 'minimal') {
    return (
      <View style={styles.minimalContainer}>
        <Icon name={icon} size={36} color={colors.textTertiary} />
        <AppText style={styles.minimalTitle}>{title}</AppText>
        <AppText style={styles.minimalMessage}>{message}</AppText>
        {actionLabel && onAction && (
          <View style={styles.actionContainer}>
            <PrimaryButton title={actionLabel} onPress={onAction} />
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.iconContainer}>
        <Icon name={icon} size={32} color={colors.primary} />
      </View>
      <AppText style={styles.title}>{title}</AppText>
      <AppText style={styles.message}>{message}</AppText>
      {actionLabel && onAction && (
        <View style={styles.actionContainer}>
          <PrimaryButton title={actionLabel} onPress={onAction} />
        </View>
      )}
    </View>
  );
};

