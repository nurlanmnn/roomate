import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, PanResponder, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { AppText } from '../AppText';
import { getInitials } from '../ui/Avatar';
import { PressableScale } from '../ui/PressableScale';
import { fontWeights, spring, springs, useReduceMotion, useThemeColors } from '../../theme';
import { circleLayout, CirclePerson, PlacedCircle } from '../../utils/circleLayout';
import { formatCurrency } from '../../utils/formatCurrency';
import { useLanguage } from '../../context/LanguageContext';

/** Circles are drawn at this size and scaled down, so growing and shrinking stays smooth and sharp. */
const BASE = 160;
/** From this radius a first name fits; below it, initials. */
const NAME_FITS = 34;
/** How far a finger pushes the circles near it. */
const PUSH = 30;
const PUSH_REACH = 150;

const SETTLE = { dampingRatio: 0.72, response: 0.6 };
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

type Finger = { x: number; y: number } | null;

const Bubble: React.FC<{
  circle: PlacedCircle;
  currency?: string | null;
  onPress?: (id: string) => void;
  /** Subscribes to a finger moving over a playful picture. */
  watch: (listener: (finger: Finger) => void) => () => void;
}> = ({ circle, currency, onPress, watch }) => {
  const colors = useThemeColors();
  const { t } = useLanguage();
  const reduceMotion = useReduceMotion();
  const { x, y, r, me } = circle;
  const at = useRef(new Animated.ValueXY({ x, y })).current;
  const push = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const size = useRef(new Animated.Value((r * 2 * 0.6) / BASE)).current;

  useEffect(() => {
    const to = (r * 2) / BASE;
    if (reduceMotion) {
      at.setValue({ x, y });
      size.setValue(to);
      return;
    }
    const { toValue: _, ...config } = spring(SETTLE, { toValue: 0 });
    const move = Animated.parallel([
      Animated.spring(at, { ...config, toValue: { x, y } }),
      Animated.spring(size, { ...config, toValue: to, restDisplacementThreshold: 0.002, restSpeedThreshold: 0.002 }),
    ]);
    move.start();
    return () => move.stop();
  }, [x, y, r, reduceMotion, at, size]);

  const place = useRef({ x, y });
  place.current = { x, y };
  useEffect(() => watch((finger) => {
    let toValue = { x: 0, y: 0 };
    if (finger) {
      const dx = place.current.x - finger.x;
      const dy = place.current.y - finger.y;
      const distance = Math.hypot(dx, dy) || 1;
      const force = PUSH * Math.max(0, 1 - distance / PUSH_REACH);
      toValue = { x: (dx / distance) * force, y: (dy / distance) * force };
    }
    const { toValue: _, ...config } = spring(finger ? springs.press : { dampingRatio: 0.45, response: 0.5 }, { toValue: 0 });
    Animated.spring(push, { ...config, toValue }).start();
  }), [watch, push]);

  const open = !me && (circle.amount ?? 0) >= 0.005 ? { amount: circle.amount ?? 0, owedToMe: Boolean(circle.owedToMe) } : null;
  const name = me ? t('expenses.you') : firstName(circle.name);
  const photo = !open && circle.avatar;
  const ink = me ? colors.onPrimary : open ? colors.text : colors.textSecondary;
  const label = open ? t(open.owedToMe ? 'home.owesYouLine' : 'home.youOweLine', { name: circle.name, amount: formatCurrency(open.amount, currency) }) : me ? name : circle.name;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.bubble, { width: r * 2, height: r * 2, left: -r, top: -r, transform: [{ translateX: Animated.add(at.x, push.x) }, { translateY: Animated.add(at.y, push.y) }] }]}
    >
      <PressableScale
        onPress={() => onPress?.(circle.id)}
        disabled={!onPress || me}
        accessibilityRole={onPress && !me ? 'button' : 'text'}
        accessibilityLabel={label}
        style={[styles.target, { borderRadius: r }]}
      >
        <Animated.View
          pointerEvents="none"
          style={[styles.disc, { left: r - BASE / 2, top: r - BASE / 2, backgroundColor: me ? colors.primary : open ? colors.primarySoft : colors.tint, transform: [{ scale: size }] }]}
        >
          {photo ? <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={120} /> : null}
        </Animated.View>
        {photo ? null : (
          <View style={{ width: r * 1.58, alignItems: 'center' }}>
            <AppText style={[styles.name, { color: ink }, !open && styles.nameAlone]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.1}>
              {open
                ? t(open.owedToMe ? 'home.fromPerson' : 'home.toPerson', { name })
                : me || r >= NAME_FITS ? name : getInitials(circle.name)}
            </AppText>
            {open ? (
              <AppText
                style={[styles.amount, { color: open.owedToMe ? colors.owed : colors.owe }, r >= 60 && styles.amountLarge]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.5}
                maxFontSizeMultiplier={1.1}
              >
                {formatCurrency(open.amount, currency)}
              </AppText>
            ) : null}
          </View>
        )}
      </PressableScale>
    </Animated.View>
  );
};

type CirclesProps = {
  /** The household, including the signed-in user (`me`). */
  people: CirclePerson[];
  currency?: string | null;
  width: number;
  height?: number;
  /** Keeps the full height and centres the circles, for a picture whose people change by themselves. */
  fixed?: boolean;
  onPersonPress?: (id: string) => void;
  /** Circles make way for a finger. */
  playful?: boolean;
  onHold?: (held: boolean) => void;
};

export const CIRCLES_HEIGHT = 232;

/**
 * The household as circles. The more money is open with someone, the larger their circle;
 * when everyone is settled they are all the same size.
 */
export const Circles: React.FC<CirclesProps> = ({ people, currency, width, height = CIRCLES_HEIGHT, fixed, onPersonPress, playful, onHold }) => {
  const reduceMotion = useReduceMotion();
  const { circles, height: used } = useMemo(() => circleLayout(people, width, height), [people, width, height]);
  const shift = fixed ? (height - used) / 2 : 0;

  const listeners = useRef(new Set<(finger: Finger) => void>()).current;
  const watch = useRef((listener: (finger: Finger) => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }).current;
  const hold = useRef(onHold);
  hold.current = onHold;

  const pan = useMemo(() => {
    // Measured from where the finger landed: the box itself never moves.
    let start = { x: 0, y: 0 };
    const tell = (finger: Finger) => listeners.forEach((listener) => listener(finger));
    const release = () => { tell(null); hold.current?.(false); };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => Boolean(playful) && !reduceMotion,
      onPanResponderGrant: (e) => {
        start = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY };
        hold.current?.(true);
        tell(start);
      },
      onPanResponderMove: (_, g) => tell({ x: start.x + g.dx, y: start.y + g.dy }),
      onPanResponderRelease: release,
      onPanResponderTerminate: release,
    });
  }, [listeners, playful, reduceMotion]);

  return (
    <View
      style={{ width, height: fixed ? height : used }}
      pointerEvents={playful ? 'box-only' : 'box-none'}
      {...(playful ? pan.panHandlers : null)}
    >
      {circles.map((c) => (
        <Bubble key={c.id} circle={shift ? { ...c, y: c.y + shift } : c} currency={currency} onPress={onPersonPress} watch={watch} />
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  // Sized like the circle itself: VoiceOver skips anything inside a box with no size.
  bubble: { position: 'absolute' },
  target: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  disc: { position: 'absolute', width: BASE, height: BASE, borderRadius: BASE / 2, overflow: 'hidden' },
  name: { fontSize: 14, lineHeight: 18 },
  nameAlone: { fontSize: 15, lineHeight: 20, fontWeight: fontWeights.semibold },
  amount: { fontSize: 17, lineHeight: 22, fontWeight: fontWeights.semibold, fontVariant: ['tabular-nums'] },
  amountLarge: { fontSize: 21, lineHeight: 27 },
});
