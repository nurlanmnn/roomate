import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import { AppText } from '../AppText';
import { Amount } from './Amount';
import { usePageLayout } from '../../hooks/usePageLayout';
import { display, PaperContext, fontWeights, spacing, spring, useReduceMotion, useThemeColors } from '../../theme';

/** Side padding of the paper, and how far a torn tooth hangs down. */
const PAPER_PADDING = 22;
const TOOTH = { width: 20, depth: 9 };

/** A torn lower edge: closes a receipt. Whole teeth, stretched to the paper's width, so nothing has to be measured first. */
const TornEdge: React.FC = () => {
  const colors = useThemeColors();
  const { width } = usePageLayout();
  const count = Math.max(1, Math.round((width - spacing.xl * 2) / TOOTH.width));
  const height = TOOTH.depth + 1;
  // Starts above the edge, so no line shows between the paper and its teeth.
  const teeth = Array.from({ length: count }, (_, i) => `L${i + 0.5} ${height}L${i + 1} 1`).join('');
  return (
    <Svg width="100%" height={height} viewBox={`0 0 ${count} ${height}`} preserveAspectRatio="none" style={styles.torn}>
      <Path d={`M0 0V1${teeth}V0Z`} fill={colors.paper} />
    </Svg>
  );
};

/**
 * A slip of paper on the coloured ground. One piece by default; a long list builds it from
 * `top`, `middle` and `end` pieces, so that rows can come and go as it scrolls.
 */
export const Paper: React.FC<{ part?: 'whole' | 'top' | 'middle' | 'end'; children?: React.ReactNode; style?: ViewStyle }> = ({
  part = 'whole', children, style,
}) => {
  const colors = useThemeColors();
  const first = part === 'whole' || part === 'top';
  const last = part === 'whole' || part === 'end';
  return (
    <View style={[styles.paper, !first && styles.raised]}>
      <PaperContext.Provider value>
      <View style={[{ backgroundColor: colors.paper }, first ? styles.first : styles.overlap, last && styles.last, part !== 'middle' && styles.padded, style]}>{children}</View>
      </PaperContext.Provider>
      {last ? <TornEdge /> : null}
    </View>
  );
};

/** The dashed line above a total. */
export const ReceiptCut: React.FC = () => {
  const colors = useThemeColors();
  const { width } = usePageLayout();
  return (
    // Lines keep the length they were first drawn at, so a new page width (a phone unfolding) draws new ones.
    <Svg key={width} width="100%" height={2} style={styles.cut}>
      <Line x1="0" y1="1" x2="100%" y2="1" stroke={colors.border} strokeWidth={2} strokeDasharray="6 5" />
    </Svg>
  );
};

type ReceiptLineProps = {
  label: string;
  /** Under the label, in small print. */
  note?: string;
  /** What a tap opens, when it isn't obvious. */
  link?: string;
  value?: number;
  currency?: string | null;
  /** Takes money off the total: shown with a minus. */
  minus?: boolean;
  /** In the history with one person: which way it moved the balance, in sign and colour. */
  direction?: 'owed' | 'owe';
  /** Words in place of an amount. */
  text?: string;
  leading?: React.ReactNode;
  /** The total at the foot of a receipt. */
  total?: boolean;
  quiet?: boolean;
  padded?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  expanded?: boolean;
};

/** One line of a receipt: what it is, dots, and how much. */
export const ReceiptLine: React.FC<ReceiptLineProps> = ({
  label, note, link, value, currency, minus, direction, text, leading, total, quiet, padded, onPress, accessibilityLabel, expanded,
}) => {
  const colors = useThemeColors();
  const { width } = usePageLayout();
  const ink = quiet ? colors.textSecondary : colors.text;
  const body = (
    <View style={[styles.line, padded && styles.padded, Boolean(leading) && styles.personLine]}>
      {leading}
      <View style={styles.grow}>
        <View style={styles.pair}>
          <AppText style={[styles.label, { color: ink }, total && styles.totalLabel]} numberOfLines={2}>{label}</AppText>
          <View style={styles.dots}>
            <Svg key={width} width="100%" height={3}>
              <Line x1="1" y1="1.5" x2="100%" y2="1.5" stroke={colors.textTertiary} strokeOpacity={0.6} strokeWidth={1.6} strokeLinecap="round" strokeDasharray="0.1 5" />
            </Svg>
          </View>
          {text !== undefined ? (
            <AppText style={[styles.text, { color: colors.textSecondary }]}>{text}</AppText>
          ) : (
            <Amount value={value ?? 0} currency={currency} size={total ? 30 : 19} direction={direction ?? (minus ? 'owe' : 'neutral')} color={direction ? undefined : ink} face="display" fit style={styles.amount} />
          )}
        </View>
        {note ? <AppText style={[styles.note, { color: colors.textSecondary }]}>{note}</AppText> : null}
        {link ? <AppText style={[styles.note, { color: colors.primary }]}>{link}</AppText> : null}
      </View>
    </View>
  );
  if (!onPress) return <View accessible accessibilityLabel={accessibilityLabel}>{body}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      style={({ pressed }) => pressed && styles.pressed}
    >
      {body}
    </Pressable>
  );
};

/** "Settled", stamped across the foot of the receipt. It comes down when the last debt is paid while you watch. */
export const SettledStamp: React.FC<{ label: string; land: boolean; delay?: number }> = ({ label, land, delay = 350 }) => {
  const colors = useThemeColors();
  const reduceMotion = useReduceMotion();
  const down = useRef(new Animated.Value(land ? 0 : 1)).current;
  useEffect(() => {
    if (!land || reduceMotion) {
      down.setValue(1);
      return;
    }
    down.setValue(0);
    const drop = Animated.sequence([
      Animated.delay(delay),
      Animated.spring(down, spring({ dampingRatio: 0.62, response: 0.3 }, { toValue: 1, restDisplacementThreshold: 0.005, restSpeedThreshold: 0.01 })),
    ]);
    drop.start();
    return () => drop.stop();
  }, [land, delay, reduceMotion, down]);
  return (
    <View style={styles.stampArea} accessible accessibilityLabel={label}>
      <Animated.View
        style={[styles.stamp, {
          borderColor: colors.primary,
          opacity: down.interpolate({ inputRange: [0, 0.3], outputRange: [0, 1], extrapolate: 'clamp' }),
          transform: [{ rotate: '-7deg' }, { scale: down.interpolate({ inputRange: [0, 1], outputRange: [1.9, 1] }) }],
        }]}
      >
        <AppText style={[styles.stampText, { color: colors.primary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} maxFontSizeMultiplier={1}>{label}</AppText>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  paper: { marginHorizontal: spacing.xl },
  // A point of paper over the piece above, or the ground shows through as a hairline between them.
  raised: { marginTop: -1 },
  overlap: { paddingTop: 1 },
  padded: { paddingHorizontal: PAPER_PADDING },
  first: { paddingTop: 18 },
  last: { paddingBottom: 14 },
  torn: { marginTop: -1 },
  cut: { marginVertical: 12 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 7 },
  personLine: { minHeight: 50 },
  grow: { flex: 1, minWidth: 0 },
  pair: { flexDirection: 'row', alignItems: 'baseline' },
  label: { fontSize: 17, lineHeight: 23, flexShrink: 1 },
  totalLabel: { fontSize: 19, lineHeight: 25, fontWeight: fontWeights.semibold },
  dots: { flexGrow: 1, flexBasis: 18, minWidth: 18, height: 3, marginHorizontal: 7 },
  amount: { maxWidth: '60%', flexShrink: 0 },
  text: { fontSize: 15, lineHeight: 20 },
  note: { fontSize: 14, lineHeight: 19, marginTop: 1 },
  pressed: { opacity: 0.55 },
  stampArea: { height: 138, alignItems: 'center', justifyContent: 'center' },
  stamp: { borderWidth: 5, borderRadius: 14, paddingHorizontal: 20, paddingTop: 4, paddingBottom: 8, maxWidth: '94%' },
  stampText: { fontSize: 54, lineHeight: 64, ...display.heavy, letterSpacing: -1 },
});
