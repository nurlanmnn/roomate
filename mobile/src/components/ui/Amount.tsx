import React, { useCallback, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, TextStyle, View, ViewStyle } from 'react-native';
import { AppText } from '../AppText';
import { display, useThemeColors, DISPLAY_MAX_FONT_SCALE } from '../../theme';
import { usePageLayout } from '../../hooks/usePageLayout';
import { formatCurrency } from '../../utils/formatCurrency';

type AmountProps = {
  value: number;
  currency?: string | null;
  /** Font size of the whole-number part. Cents render at about 45% of this, raised. */
  size?: number;
  /**
   * owed: money coming to the user (prefixed "+"). owe: money the user owes (prefixed "−").
   * neutral: no sign, default colour. Direction is never shown by colour alone.
   */
  direction?: 'owed' | 'owe' | 'neutral';
  /** Overrides the direction colour. */
  color?: string;
  weight?: 'semibold' | 'bold' | 'extrabold';
  /** The display face below its usual size, as on a receipt. */
  face?: 'display';
  /** Shrinks as one piece to stay on one line inside narrow containers (default on). */
  fit?: boolean;
  style?: ViewStyle;
  accessibilityLabel?: string;
};

/** Never draw money smaller than this fraction of the requested size. */
const MIN_SCALE = 0.3;
/** Headroom so rounding in glyph metrics never tips a fitted amount into truncation. */
const FIT_SAFETY = 0.97;

type FitState = { key: string; natural: number; available: number };

const computeScale = (natural: number, available: number) =>
  natural > 0 && available > 0 && available < natural - 0.5
    ? Math.max(MIN_SCALE, (available / natural) * FIT_SAFETY)
    : 1;

const MeasuredAmount: React.FC<AmountProps> = ({
  value,
  currency,
  size = 22,
  direction = 'neutral',
  color,
  weight = 'bold',
  face,
  fit = true,
  style,
  accessibilityLabel,
}) => {
  const colors = useThemeColors();
  const formatted = formatCurrency(Math.abs(value), currency);
  const sign = direction === 'owed' ? '+' : direction === 'owe' ? '−' : value < 0 ? '−' : '';
  const tint =
    color ?? (direction === 'owed' ? colors.owed : direction === 'owe' ? colors.owe : colors.text);
  const label = accessibilityLabel ?? `${sign}${formatted}`;

  // An off-screen copy at full size gives the natural width, the
  // outer view reports the room it gets, and every part scales by the same factor.
  const fitKey = `${sign}|${formatted}|${size}|${weight}|${face}`;
  const [fitState, setFitState] = useState<FitState>({ key: fitKey, natural: 0, available: 0 });
  const state = fitState.key === fitKey ? fitState : { key: fitKey, natural: 0, available: 0 };
  // Both layouts scale from measured widths. iOS's own adjustsFontSizeToFit is not used:
  // in rows that hug their content it can shrink far below minimumFontScale.
  const scale = fit ? computeScale(state.natural, state.available) : 1;

  const onMeasure = useCallback(
    (e: LayoutChangeEvent) => {
      const natural = e.nativeEvent.layout.width;
      setFitState((prev) => {
        // A new amount starts over: its first outer layout is unscaled again.
        const base = prev.key === fitKey ? prev : { key: fitKey, natural: 0, available: 0 };
        return Math.abs(base.natural - natural) < 0.5 ? base : { ...base, natural };
      });
    },
    [fitKey]
  );

  const onOuterLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const width = e.nativeEvent.layout.width;
      setFitState((prev) => {
        const base = prev.key === fitKey ? prev : { key: fitKey, natural: 0, available: 0 };
        // The outer view hugs its content, so once scaled it reports the scaled width.
        // Only record a width while unscaled, or when the room squeezes the scaled amount further or has grown.
        if (base.available > 0 && base.natural > 0) {
          const drawn = base.natural * computeScale(base.natural, base.available);
          if (width >= drawn - 1 && width <= base.available + 0.5) return base;
        }
        return Math.abs(base.available - width) < 0.5 ? base : { ...base, available: width };
      });
    },
    [fitKey]
  );

  const base: TextStyle = {
    ...(size >= 40 || face === 'display' ? display.heavy : { fontWeight: weight === 'extrabold' ? '800' : weight === 'semibold' ? '600' : '700' }),
    color: tint,
    fontVariant: ['tabular-nums'],
  };

  const renderSingle = (k: number, measuring: boolean) => (
    <AppText
      style={[base, measuring ? styles.noShrink : styles.head, { fontSize: size * k, lineHeight: Math.round(size * k * 1.2), letterSpacing: size >= 40 ? -0.02 * size * k : 0 }]}
      numberOfLines={1}
      maxFontSizeMultiplier={DISPLAY_MAX_FONT_SCALE}
    >
      {sign ? `${sign} ` : ''}
      {formatted}
    </AppText>
  );
  return (
    <View
      style={[styles.single, style]}
      accessible
      accessibilityLabel={label}
      onLayout={fit ? onOuterLayout : undefined}
    >
      {renderSingle(scale, false)}
      {fit ? (
        <View
          style={styles.measureBox}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <View style={styles.measureRow} onLayout={onMeasure}>
            {renderSingle(1, true)}
          </View>
        </View>
      ) : null}
    </View>
  );
};

/**
 * Money on one line large in the display face, otherwise in the system's. With `fit` (the default) it shrinks to its container
 * and is never cut off with an ellipsis. A new page width (a phone folding) measures it afresh: it only ever
 * shrinks by itself, and mid-fold there is a moment with hardly any room.
 */
export const Amount: React.FC<AmountProps> = (props) => {
  const { width } = usePageLayout();
  return <MeasuredAmount key={width} {...props} />;
};

const styles = StyleSheet.create({
  single: {
    flexShrink: 1,
    minWidth: 0,
  },
  head: {
    flexShrink: 1,
  },
  noShrink: {
    flexShrink: 0,
  },
  measureBox: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 4000,
    opacity: 0,
    alignItems: 'flex-start',
  },
  measureRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
});
