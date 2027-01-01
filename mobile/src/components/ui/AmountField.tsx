import type { TextInputInstance } from 'react-native';
import React from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText } from '../AppText';
import { cleanAmountInput } from '../../utils/money';
import { useThemeColors, fontSizes, fontWeights, spacing, DISPLAY_MAX_FONT_SCALE } from '../../theme';

type AmountFieldProps = {
  value: string;
  onChangeText: (text: string) => void;
  /** ISO code shown under the figure, e.g. EUR. */
  currency: string;
  /** Currency sign set beside the figure, e.g. €. */
  symbol: string;
  /** Spoken label, e.g. "Total amount". */
  label: string;
  autoFocus?: boolean;
  hideCaption?: boolean;
  /** Replaces the currency line with a share summary. */
  supportingText?: string;
  /** Extra context after the currency code, e.g. the household name. */
  meta?: string;
  /** Owe / owed tint for a payment figure; neutral by default. */
  tone?: 'neutral' | 'owe' | 'owed';
};

/** Size steps so long amounts stay on one line at 375pt without the caret jumping. */
const sizeFor = (length: number) => (length <= 6 ? 64 : length <= 8 ? 52 : length <= 10 ? 42 : 34);

/**
 * The money figure of an entry form: a centred input with the currency sign beside it,
 * the same voice as the balance on Home. The whole block is the
 * tap target, so the keypad opens wherever the figure is touched.
 */
export const AmountField: React.FC<AmountFieldProps> = ({
  value,
  onChangeText,
  currency,
  symbol,
  label,
  autoFocus,
  hideCaption = false,
  supportingText,
  meta,
  tone = 'neutral',
}) => {
  const colors = useThemeColors();
  const inputRef = React.useRef<TextInputInstance>(null);
  const size = sizeFor(Math.max(value.length, 4));
  const figureColor = tone === 'owe' ? colors.owe : tone === 'owed' ? colors.owed : colors.text;
  const empty = value.length === 0;
  const [focused, setFocused] = React.useState(false);
  // iOS doesn't grow a TextInput reliably as digits are typed, so a hidden copy sets its width.
  const [textWidth, setTextWidth] = React.useState(0);

  return (
    <Pressable
      onPress={() => inputRef.current?.focus()}
      accessible={false}
      style={styles.block}
    >
      {!hideCaption ? <AppText style={[styles.caption, { color: colors.textSecondary }]}>{label}</AppText> : null}
      <View style={styles.figureRow}>
        <AppText
          style={[
            styles.symbol,
            { color: empty ? colors.textTertiary : colors.textSecondary, fontSize: Math.round(size * 0.48) },
          ]}
          maxFontSizeMultiplier={DISPLAY_MAX_FONT_SCALE}
        >
          {symbol}
        </AppText>
        <TextInput
          ref={inputRef}
          // The first tap goes to the block, which puts the cursor after the figure; iOS would put it in front.
          pointerEvents={focused ? 'auto' : 'none'}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          value={value}
          onChangeText={(text) => onChangeText(cleanAmountInput(text))}
          placeholder="0"
          placeholderTextColor={colors.textTertiary}
          selectionColor={colors.primary}
          cursorColor={colors.primary}
          keyboardType="decimal-pad"
          autoFocus={autoFocus}
          accessibilityLabel={`${label} (${currency})`}
          maxFontSizeMultiplier={DISPLAY_MAX_FONT_SCALE}
          style={[styles.input, { color: figureColor, fontSize: size, width: textWidth ? textWidth + 12 : undefined }]}
        />
        <View style={styles.measure} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <AppText
            numberOfLines={1}
            maxFontSizeMultiplier={DISPLAY_MAX_FONT_SCALE}
            onLayout={(e) => setTextWidth(Math.ceil(e.nativeEvent.layout.width))}
            style={[styles.input, styles.measureText, { fontSize: size }]}
          >
            {value || '0'}
          </AppText>
        </View>
      </View>
      <AppText style={[styles.code, { color: colors.textSecondary }]}>{supportingText ?? (meta ? `${currency}, ${meta}` : currency)}</AppText>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  block: {
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  caption: {
    fontSize: fontSizes.sm,
  },
  figureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xxs,
    maxWidth: '100%',
    marginTop: spacing.xxs,
  },
  symbol: {
    fontWeight: fontWeights.semibold,
  },
  input: {
    fontWeight: fontWeights.bold,
    letterSpacing: -1.5,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
    minWidth: 48,
    minHeight: 44,
    maxWidth: '90%',
    paddingVertical: 0,
  },
  measure: { position: 'absolute', left: 0, top: 0, width: 2000, alignItems: 'flex-start', opacity: 0 },
  measureText: { minWidth: 0, maxWidth: undefined },
  code: {
    fontSize: 14,
    textAlign: 'center',
  },
});
