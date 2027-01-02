import type { TextInputInstance } from 'react-native';
import React from 'react';
import { Dimensions, Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '../AppText';
import { PrimaryButton } from '../PrimaryButton';
import { display, fontWeights, inputReset, spacing, useThemeColors } from '../../theme';
import { useLanguage } from '../../context/LanguageContext';
import { usePageLayout } from '../../hooks/usePageLayout';

/**
 * One way to fill something in, used by every add and edit form:
 * title and Cancel on top, the main thing set large, the details as quiet rows, one button at the bottom.
 */

/**
 * Fills a modal page and keeps its footer above the keyboard. Put a flexing ScrollView and a FormFooter inside.
 * On iOS it uses the keyboard's own height: KeyboardAvoidingView measures the page, which is still moving when a
 * form opens with a focused field, and left the button half hidden.
 */
export const FormScreen: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [keyboard, setKeyboard] = React.useState(0);
  const { gutter } = usePageLayout();
  React.useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const subscription = Keyboard.addListener('keyboardWillChangeFrame', (e) => {
      Keyboard.scheduleLayoutAnimation(e);
      setKeyboard(Math.max(0, Dimensions.get('window').height - e.endCoordinates.screenY));
    });
    return () => subscription.remove();
  }, []);
  if (Platform.OS !== 'ios') return <KeyboardAvoidingView style={[styles.fill, gutter]} behavior="height">{children}</KeyboardAvoidingView>;
  return <View style={[styles.fill, gutter, { paddingBottom: keyboard }]}>{children}</View>;
};

/** Title on the left, Cancel on the right. */
export const FormHeader: React.FC<{ title: string; onCancel: () => void }> = ({ title, onCancel }) => {
  const colors = useThemeColors();
  const { t } = useLanguage();
  return (
    <View style={styles.header}>
      <AppText accessibilityRole="header" style={[styles.title, { color: colors.text }]} maxFontSizeMultiplier={1.3}>{title}</AppText>
      <Pressable accessibilityRole="button" onPress={onCancel} hitSlop={8} style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}>
        <AppText style={[styles.cancelText, { color: colors.primary }]}>{t('common.cancel')}</AppText>
      </Pressable>
    </View>
  );
};

/** Leaving a field with only spaces in it empties it, so its hint shows again. */
const clearBlank = ({ value, onChangeText, onBlur }: TextInputProps): TextInputProps['onBlur'] => (event) => {
  if (value && !value.trim()) onChangeText?.('');
  onBlur?.(event);
};

type NameFieldProps = Omit<TextInputProps, 'style'> & { label: string };

/** The one thing the form is about (event title, item name), typed straight onto the page. */
export const NameField = React.forwardRef<TextInputInstance, NameFieldProps>(function NameField({ label, placeholder, ...input }, ref) {
  const colors = useThemeColors();
  return (
    <TextInput
      ref={ref}
      accessibilityLabel={label}
      placeholder={placeholder ?? label}
      placeholderTextColor={colors.textTertiary}
      selectionColor={colors.primary}
      cursorColor={colors.primary}
      autoCapitalize="sentences"
      maxFontSizeMultiplier={1.4}
      style={[styles.name, { color: colors.text }]}
      {...input}
      onBlur={clearBlank(input)}
    />
  );
});

type FormRowProps = {
  label: string;
  value?: string;
  /** Replaces `value`: a switch, avatars, a stepper. */
  children?: React.ReactNode;
  onPress?: () => void;
  separator?: boolean;
  danger?: boolean;
  accessibilityLabel?: string;
};

/**
 * Label on the left, current value on the right. Tapping opens the choice.
 * It closes the keyboard first: left open, iOS brings it back when the choice closes, over the rows below.
 */
export const FormRow: React.FC<FormRowProps> = ({ label, value, children, onPress, separator = true, danger, accessibilityLabel }) => {
  const colors = useThemeColors();
  const row: ViewStyle = { borderBottomColor: colors.border, borderBottomWidth: separator ? StyleSheet.hairlineWidth : 0 };
  const content = (
    <>
      <AppText style={[styles.label, { color: colors.text }]}>{label}</AppText>
      {children ?? <AppText style={[styles.value, { color: danger ? colors.danger : colors.textSecondary }]}>{value}</AppText>}
    </>
  );
  if (!onPress) return <View style={[styles.row, row]}>{content}</View>;
  return (
    <Pressable
      onPress={() => { Keyboard.dismiss(); onPress(); }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? [label, value].filter(Boolean).join(', ')}
      style={({ pressed }) => [styles.row, row, pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  );
};

type FormInputRowProps = Omit<TextInputProps, 'style'> & { label: string; separator?: boolean };

/** A row typed into directly, the text on the right where the other rows show their value. */
export const FormInputRow: React.FC<FormInputRowProps> = ({ label, separator = true, ...input }) => {
  const colors = useThemeColors();
  const ref = React.useRef<TextInputInstance>(null);
  return (
    <Pressable
      accessible={false}
      onPress={() => ref.current?.focus()}
      style={[styles.row, styles.inputRow, { borderBottomColor: colors.border, borderBottomWidth: separator ? StyleSheet.hairlineWidth : 0 }]}
    >
      <AppText style={[styles.label, { color: colors.text }]}>{label}</AppText>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        placeholderTextColor={colors.textTertiary}
        selectionColor={colors.primary}
        cursorColor={colors.primary}
        scrollEnabled={input.multiline ? false : undefined}
        style={[styles.input, { color: colors.text }]}
        {...input}
        onBlur={clearBlank(input)}
      />
    </Pressable>
  );
};

type FormFooterProps = { title: string; onPress: () => void; disabled?: boolean; loading?: boolean; danger?: boolean; children?: React.ReactNode };

/** The single action, full width, clear of the home indicator. `children` go under it (a quiet second action). */
export const FormFooter: React.FC<FormFooterProps> = ({ title, onPress, disabled, loading, danger, children }) => {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
      <PrimaryButton title={title} onPress={() => { Keyboard.dismiss(); onPress(); }} disabled={disabled} loading={loading} variant={danger ? 'danger' : 'primary'} />
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // The field brings its own padding, so typing rows stay as tall as the others.
  inputRow: { paddingVertical: 0 },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.xl, paddingTop: spacing.lg, paddingBottom: spacing.sm,
  },
  title: { flex: 1, fontSize: 28, lineHeight: 34, ...display.heavy, letterSpacing: -0.4 },
  cancel: { minHeight: 44, justifyContent: 'center', maxWidth: '40%' },
  cancelText: { fontSize: 17 },
  pressed: { opacity: 0.55 },
  name: {
    fontSize: 24, lineHeight: 30, fontWeight: fontWeights.semibold, letterSpacing: -0.2,
    minHeight: 60, paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.md,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 60, paddingVertical: spacing.sm, marginHorizontal: spacing.xl },
  label: { flexShrink: 1, flexGrow: 1, fontSize: 17, lineHeight: 22 },
  value: { flexShrink: 1, maxWidth: '65%', fontSize: 17, lineHeight: 22, textAlign: 'right' },
  input: { ...inputReset, flexGrow: 1, flexShrink: 1, minWidth: '45%', maxWidth: '70%', minHeight: 44, paddingVertical: spacing.sm, fontSize: 17, lineHeight: 22, textAlign: 'right' },
  footer: { paddingHorizontal: spacing.xl, paddingTop: spacing.md },
});
