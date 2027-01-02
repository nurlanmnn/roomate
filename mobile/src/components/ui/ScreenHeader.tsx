import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { Icon, IconName } from './Icon';
import { SearchBar } from './SearchBar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '../AppText';
import { PressableScale } from './PressableScale';
import { display, useThemeColors, fontSizes, fontWeights, spacing } from '../../theme';

type HeaderIconButtonProps = {
  icon: IconName;
  onPress: () => void;
  accessibilityLabel: string;
  /** On the blue ground of a receipt screen. */
  onGround?: boolean;
};

/** Round 44pt icon button at the end of a screen's title row. */
export const HeaderIconButton: React.FC<HeaderIconButtonProps> = ({ icon, onPress, accessibilityLabel, onGround }) => {
  const colors = useThemeColors();
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={4}
      style={({ pressed }) => [styles.iconButton, { backgroundColor: onGround ? colors.paper : colors.tint }, pressed && styles.pressed]}
    >
      <Icon name={icon} size={21} color={colors.text} />
    </PressableScale>
  );
};

type ScreenHeaderProps = {
  title: string;
  subtitle?: string;
  /** Makes the title a button with a chevron (household or list switcher). */
  onPressTitle?: () => void;
  titleAccessibilityLabel?: string;
  /** `HeaderIconButton`s, right-aligned. */
  right?: React.ReactNode;
  style?: ViewStyle;
};

/** Title row of a tab screen, set straight on the ground below the status bar. */
export const ScreenHeader: React.FC<ScreenHeaderProps> = ({
  title, subtitle, onPressTitle, titleAccessibilityLabel, right, style,
}) => {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const text = (
    <AppText
      accessibilityRole={onPressTitle ? undefined : 'header'}
      style={[styles.title, { color: colors.text }]}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.75}
      maxFontSizeMultiplier={1.3}
    >
      {title}
    </AppText>
  );
  return (
    <View style={[styles.header, { paddingTop: insets.top + spacing.xs }, style]}>
      <View style={styles.row}>
        {onPressTitle ? (
          <PressableScale
            onPress={onPressTitle}
            accessibilityRole="button"
            accessibilityLabel={titleAccessibilityLabel ?? title}
            hitSlop={8}
            style={({ pressed }) => [styles.switcher, pressed && styles.pressed]}
          >
            {text}
            <Icon name="chevron-down" size={18} color={colors.textSecondary} />
          </PressableScale>
        ) : (
          <View style={styles.titleBlock}>{text}</View>
        )}
        {right ? <View style={styles.right}>{right}</View> : null}
      </View>
      {subtitle ? <AppText style={[styles.subtitle, { color: colors.textSecondary }]}>{subtitle}</AppText> : null}
    </View>
  );
};

type SearchHeaderProps = {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  cancelLabel: string;
  onCancel: () => void;
};

/** Takes the title row's place while searching, at the same height, so nothing below it moves. */
export const SearchHeader: React.FC<SearchHeaderProps> = ({ value, onChangeText, placeholder, cancelLabel, onCancel }) => {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.header, { paddingTop: insets.top + spacing.xs }]}>
      <View style={styles.row}>
        <SearchBar value={value} onChangeText={onChangeText} placeholder={placeholder} autoFocus style={styles.search} />
        <PressableScale
          onPress={onCancel}
          accessibilityRole="button"
          hitSlop={8}
          style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
        >
          <AppText style={[styles.cancelText, { color: colors.primary }]} maxFontSizeMultiplier={1.3}>{cancelLabel}</AppText>
        </PressableScale>
      </View>
    </View>
  );
};

/** Keeps the clock legible while a screen scrolls under it. */
export const StatusBarCover: React.FC = () => {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  return <View pointerEvents="none" style={[styles.cover, { height: insets.top, backgroundColor: colors.canvas }]} />;
};

const styles = StyleSheet.create({
  header: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, minHeight: 48 },
  titleBlock: { flex: 1, minWidth: 0 },
  switcher: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, flexShrink: 1 },
  title: { fontSize: fontSizes.xxl, ...display.heavy, letterSpacing: -0.5, flexShrink: 1 },
  subtitle: { fontSize: fontSizes.md - 1, marginTop: 2 },
  right: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  iconButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  search: { flex: 1 },
  cancel: { minHeight: 44, justifyContent: 'center' },
  cancelText: { fontSize: 17 },
  pressed: { opacity: 0.6 },
  cover: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10 },
});
