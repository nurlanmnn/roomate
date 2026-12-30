import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import Svg, { Circle, Path } from 'react-native-svg';
import { AppText } from '../AppText';
import { Avatar } from '../ui/Avatar';
import { fontWeights, radii, spacing, spring, useReduceMotion, useThemeColors } from '../../theme';
import { formatCurrency } from '../../utils/formatCurrency';
import { useLanguage } from '../../context/LanguageContext';
import { levelRise } from '../../utils/levelLayout';

/** `middle` is the resting height of the middle of the line. */
const TALL = { height: 292, middle: 148 };
const SHORT = { height: 236, middle: 118 };
const AVATAR = 48;
const BLEED = 60;
const FIELD = 460;

/** `x` is a share of the width; no `amount` means settled. */
type Seat = { x: number; amount?: number; owedToMe?: boolean };
type Scene = { caption: string; cost?: number; seats: [Seat, Seat, Seat] };

const NAMES = ['Leo', 'Mia', 'Sam'];
/** One evening in a household of four. Each cost is split four ways, so the amounts add up. */
const SCENES: Scene[] = [
  { caption: 'home.settledHero', seats: [{ x: 0.2 }, { x: 0.5 }, { x: 0.8 }] },
  {
    caption: 'auth.landingGroceries',
    cost: 48,
    seats: [{ x: 0.54, amount: 12, owedToMe: true }, { x: 0.715, amount: 12, owedToMe: true }, { x: 0.89, amount: 12, owedToMe: true }],
  },
  {
    caption: 'auth.landingDinner',
    cost: 96,
    seats: [{ x: 0.22, amount: 12 }, { x: 0.65, amount: 12, owedToMe: true }, { x: 0.88, amount: 12, owedToMe: true }],
  },
];
const RISES = SCENES.map(({ seats }) =>
  levelRise(seats.map((s, i) => ({ id: NAMES[i], name: NAMES[i], amount: s.amount ?? 0, owedToMe: Boolean(s.owedToMe) }))));

const SCENE_MS = 3600;
/** Nothing to read while everyone is settled. */
const SETTLED_MS = 1800;
/** The caption falls for this long before the line gives way under it. */
const LANDING_MS = 260;
/** How far a finger at the edge tips the line, and how far everyone slides downhill. */
const PRESS_RISE = 110;
const SLIDE = 26;

/** The welcome screen's level: a short story that repeats, and a line that gives under a finger. */
export const WelcomeLevel: React.FC<{ currency: string }> = ({ currency }) => {
  const colors = useThemeColors();
  const { t } = useLanguage();
  const { width, height: windowHeight } = useWindowDimensions();
  const { height, middle } = windowHeight < 740 ? SHORT : TALL;
  const reduceMotion = useReduceMotion();
  const focused = useIsFocused();

  const [caption, setCaption] = useState(0);
  const [scene, setScene] = useState(0);
  const [held, setHeld] = useState(false);
  const tilt = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(0)).current;
  const drop = useRef(new Animated.Value(1)).current;
  const labels = useRef(new Animated.Value(1)).current;
  const xs = useRef(SCENES[0].seats.map((s) => new Animated.Value(s.x))).current;

  // The next line of the story, unless someone is playing with it.
  useEffect(() => {
    if (reduceMotion || !focused || held) return;
    const timer = setTimeout(() => setCaption((c) => (c + 1) % SCENES.length), caption === 0 ? SETTLED_MS : SCENE_MS);
    return () => clearTimeout(timer);
  }, [caption, reduceMotion, focused, held]);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reduceMotion) return;
    drop.setValue(0);
    Animated.spring(drop, spring({ dampingRatio: 0.7, response: 0.4 }, { toValue: 1, restDisplacementThreshold: 0.01, restSpeedThreshold: 0.01 })).start();
    Animated.timing(labels, { toValue: 0, duration: LANDING_MS / 2, useNativeDriver: true }).start();
    const land = setTimeout(() => {
      setScene(caption);
      Animated.spring(tilt, spring({ dampingRatio: 0.45, response: 0.75 }, { toValue: RISES[caption] })).start();
      SCENES[caption].seats.forEach((seat, i) =>
        Animated.spring(xs[i], spring({ dampingRatio: 0.8, response: 0.7 }, { toValue: seat.x, restDisplacementThreshold: 0.001, restSpeedThreshold: 0.001 })).start());
      Animated.timing(labels, { toValue: 1, duration: 260, delay: 220, useNativeDriver: true }).start();
    }, LANDING_MS);
    return () => clearTimeout(land);
  }, [caption, reduceMotion, drop, labels, tilt, xs]);

  // Without motion: the one picture that shows both directions.
  useEffect(() => {
    if (!reduceMotion) return;
    const still = SCENES.length - 1;
    setCaption(still);
    setScene(still);
    drop.setValue(1);
    labels.setValue(1);
    tilt.setValue(RISES[still]);
    SCENES[still].seats.forEach((seat, i) => xs[i].setValue(seat.x));
  }, [reduceMotion, drop, labels, tilt, xs]);

  const pan = useMemo(() => {
    const lean = (pageX: number) => {
      const side = Math.max(-1, Math.min(1, (pageX - width / 2) / (width / 2)));
      Animated.spring(press, spring({ dampingRatio: 0.85, response: 0.3 }, { toValue: -side })).start();
    };
    const release = () => {
      setHeld(false);
      Animated.spring(press, spring({ dampingRatio: 0.35, response: 0.6 }, { toValue: 0, restDisplacementThreshold: 0.005, restSpeedThreshold: 0.005 })).start();
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !reduceMotion,
      onPanResponderGrant: (e) => { setHeld(true); lean(e.nativeEvent.pageX); },
      onPanResponderMove: (e) => lean(e.nativeEvent.pageX),
      onPanResponderRelease: release,
      onPanResponderTerminate: release,
    });
  }, [press, reduceMotion, width]);

  const { rises, slide, rotate } = useMemo(() => {
    const total = Animated.add(tilt, Animated.multiply(press, PRESS_RISE));
    return {
      rises: total,
      slide: Animated.multiply(press, -SLIDE),
      // For slopes this shallow, rise / width is the angle in radians.
      rotate: total.interpolate({ inputRange: [-width, width], outputRange: ['1rad', '-1rad'] }),
    };
  }, [press, tilt, width]);

  const span = width + BLEED * 2;
  const labelWidth = Math.round(width * 0.15);
  const { caption: captionKey, cost } = SCENES[caption];

  return (
    <View style={[styles.box, { height }]} {...pan.panHandlers}>
      <Animated.View pointerEvents="none" style={[styles.drawing, { width: span, left: -BLEED, top: middle - FIELD, transform: [{ rotate }] }]}>
        <Svg width={span} height={FIELD * 2}>
          <Path d={`M0 ${FIELD}H${span}V${FIELD * 2}H0Z`} fill={colors.tint} />
          <Path d={`M0 ${FIELD}H${span}`} stroke={colors.primary} strokeWidth={2.5} />
          <Circle cx={span / 2} cy={FIELD} r={5} fill={colors.primary} />
        </Svg>
      </Animated.View>

      {SCENES[scene].seats.map((seat, i) => {
        const x = Animated.add(Animated.multiply(xs[i], width), slide);
        const y = Animated.multiply(rises, Animated.add(0.5, Animated.multiply(x, -1 / width)));
        return (
          <Animated.View
            key={NAMES[i]}
            pointerEvents="none"
            style={[styles.person, { width: labelWidth, top: middle - AVATAR - 1, left: -labelWidth / 2, transform: [{ translateX: x }, { translateY: y }] }]}
          >
            <Avatar name={NAMES[i]} size={AVATAR} />
            <Animated.View style={[styles.labels, { opacity: labels }]}>
              <AppText style={[styles.name, { color: colors.textSecondary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.1}>
                {seat.amount ? t(seat.owedToMe ? 'home.fromPerson' : 'home.toPerson', { name: NAMES[i] }) : NAMES[i]}
              </AppText>
              {seat.amount ? (
                <AppText style={[styles.amount, { color: seat.owedToMe ? colors.owed : colors.owe }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1.1}>
                  {formatCurrency(seat.amount, currency)}
                </AppText>
              ) : null}
            </Animated.View>
          </Animated.View>
        );
      })}

      <Animated.View
        pointerEvents="none"
        style={[styles.captionRow, {
          opacity: drop.interpolate({ inputRange: [0, 0.4], outputRange: [0, 1], extrapolate: 'clamp' }),
          transform: [{ translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [-64, 0] }) }],
        }]}
      >
        <View style={[styles.caption, { backgroundColor: colors.tint }]}>
          <AppText style={[styles.captionText, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.2}>
            {t(captionKey, cost ? { amount: formatCurrency(cost, currency) } : undefined)}
          </AppText>
        </View>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  box: { overflow: 'hidden' },
  drawing: { position: 'absolute', height: FIELD * 2 },
  person: { position: 'absolute', alignItems: 'center' },
  labels: { alignItems: 'center', marginTop: 20, alignSelf: 'stretch' },
  name: { fontSize: 14, lineHeight: 18 },
  amount: { fontSize: 17, lineHeight: 22, fontWeight: fontWeights.semibold, fontVariant: ['tabular-nums'] },
  captionRow: { position: 'absolute', top: 8, left: spacing.xl, right: spacing.xl, alignItems: 'center' },
  caption: { minHeight: 40, justifyContent: 'center', paddingHorizontal: spacing.lg, borderRadius: radii.pill },
  captionText: { fontSize: 16, lineHeight: 22, fontWeight: fontWeights.semibold },
});
