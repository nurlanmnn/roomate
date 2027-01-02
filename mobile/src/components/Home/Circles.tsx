import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, PanResponder, StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { AppText } from '../AppText';
import { Eyes } from '../ui/Eyes';
import { PressableScale } from '../ui/PressableScale';
import { display, fontWeights, spring, springs, useReduceMotion, useThemeColors } from '../../theme';
import { circleLayout, CirclePerson, isOpen, PlacedCircle } from '../../utils/circleLayout';
import { formatCurrency } from '../../utils/formatCurrency';
import { useLanguage } from '../../context/LanguageContext';
import { usePersonColor } from '../../hooks/usePersonColor';

/** Circles are drawn at this size and scaled down, so growing and shrinking stays smooth and sharp. */
const BASE = 220;
/** An eye's radius against the circle's. */
const EYE = 0.155;
/** How far a finger pushes the circles near it. */
const PUSH = 30;
const PUSH_REACH = 150;
/** Time between two blinks or glances, in ms. */
const STILL = { least: 2200, most: 6500 };
const GLANCE_MS = 900;

const SETTLE = { dampingRatio: 0.72, response: 0.6 };
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

type Point = { x: number; y: number };
type Finger = Point | null;

/** Which way to look from one point to another, as -1 to 1 each way. */
const toward = (from: Point, to: Point): Point => {
  const distance = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return { x: (to.x - from.x) / distance, y: (to.y - from.y) / distance };
};

/** An animated pair of eyes: where they rest, a finger to follow, and a blink or a glance now and then. */
const useGaze = (at: Point, focus: Point | undefined, awake: boolean) => {
  const reduceMotion = useReduceMotion();
  const gaze = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const lid = useRef(new Animated.Value(1)).current;
  const fx = focus?.x;
  const fy = focus?.y;
  const { x, y } = at;
  // On their own, they look up.
  const home = useMemo(
    () => (fx === undefined || fy === undefined ? { x: 0.25, y: -0.8 } : toward({ x, y }, { x: fx, y: fy })),
    [x, y, fx, fy]
  );
  const homeRef = useRef(home);
  homeRef.current = home;
  const look = useRef((to: Point | null) => {
    const { toValue: _, ...config } = spring(springs.ui, { toValue: 0, restDisplacementThreshold: 0.01, restSpeedThreshold: 0.01 });
    Animated.spring(gaze, { ...config, toValue: to ?? homeRef.current }).start();
  }).current;

  useEffect(() => {
    if (reduceMotion) gaze.setValue(home);
    else look(home);
  }, [home, reduceMotion, gaze, look]);

  useEffect(() => {
    if (!awake || reduceMotion) return;
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      timer = setTimeout(() => {
        if (Math.random() < 0.6) {
          Animated.sequence([
            Animated.timing(lid, { toValue: 0.08, duration: 70, useNativeDriver: true }),
            Animated.timing(lid, { toValue: 1, duration: 110, useNativeDriver: true }),
          ]).start();
          wait();
          return;
        }
        const angle = Math.random() * Math.PI * 2;
        look({ x: Math.cos(angle), y: Math.sin(angle) });
        timer = setTimeout(() => { look(null); wait(); }, GLANCE_MS);
      }, STILL.least + Math.random() * (STILL.most - STILL.least));
    };
    wait();
    return () => {
      clearTimeout(timer);
      lid.stopAnimation();
      lid.setValue(1);
      look(null);
    };
  }, [awake, reduceMotion, lid, look]);

  return { gaze, lid, look };
};

const Bubble: React.FC<{
  circle: PlacedCircle;
  currency?: string | null;
  onPress?: (id: string) => void;
  /** Subscribes to a finger moving over a playful picture. */
  watch: (listener: (finger: Finger) => void) => () => void;
  /** Where they look: everyone at you, and you at the largest. */
  focus?: Point;
  /** Nothing is owed by or to them: eyes closed. */
  resting: boolean;
  /** The screen is in front. */
  alive: boolean;
}> = ({ circle, currency, onPress, watch, focus, resting, alive }) => {
  const colors = useThemeColors();
  const colorOf = usePersonColor();
  const { t } = useLanguage();
  const reduceMotion = useReduceMotion();
  const { x, y, r, me } = circle;
  const { gaze, lid, look } = useGaze(circle, focus, alive && !resting);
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
    look(finger ? toward(place.current, finger) : null);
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
  }), [watch, push, look]);

  const open = isOpen(circle) ? { amount: circle.amount ?? 0, owedToMe: Boolean(circle.owedToMe) } : null;
  const name = me ? t('expenses.you') : firstName(circle.name);
  // The welcome picture's people are in no household, so they bring their colour.
  const { fill, ink } = me
    ? { fill: colors.personYou, ink: colors.onPersonYou }
    : circle.hue !== undefined ? { fill: colors.people[circle.hue], ink: colors.onPerson } : colorOf(circle.id);
  const amountSize = Math.round(Math.min(34, Math.max(17, r * 0.34)));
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
          style={[styles.disc, { left: r - BASE / 2, top: r - BASE / 2, backgroundColor: fill, transform: [{ scale: size }] }]}
        />
        <View style={{ width: r * 1.58, alignItems: 'center' }}>
          <View style={{ marginBottom: r * 0.07 }} pointerEvents="none">
            <Eyes size={r * EYE} x={gaze.x} y={gaze.y} lid={lid} closed={resting} ink={ink} />
          </View>
          <AppText style={[styles.name, { color: ink }, !open && styles.nameAlone]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1.1}>
            {open ? t(open.owedToMe ? 'home.fromPerson' : 'home.toPerson', { name }) : name}
          </AppText>
          {open ? (
            <AppText
              style={[styles.amount, { color: ink, fontSize: amountSize, lineHeight: Math.round(amountSize * 1.2) }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.5}
              maxFontSizeMultiplier={1.1}
            >
              {formatCurrency(open.amount, currency)}
            </AppText>
          ) : null}
        </View>
      </PressableScale>
    </Animated.View>
  );
};

const shiftDown = (circle: PlacedCircle | undefined, by: number) => (circle ? { x: circle.x, y: circle.y + by } : undefined);

type CirclesProps = {
  /** The household, including the signed-in user (`me`). */
  people: CirclePerson[];
  currency?: string | null;
  width: number;
  height: number;
  /** Keeps the full height and centres the circles, for a picture whose people change by themselves. */
  fixed?: boolean;
  onPersonPress?: (id: string) => void;
  /** Circles make way for a finger. */
  playful?: boolean;
  onHold?: (held: boolean) => void;
};

/** Room for the picture: less on a small phone, where the list below needs it. */
export const circlesHeight = (windowHeight: number) => (windowHeight < 740 ? 232 : 300);

/**
 * The household as its characters, each in their own colour. The more money is open with someone,
 * the larger they are; when everyone is settled they are all the same size, with their eyes closed.
 */
export const Circles: React.FC<CirclesProps> = ({ people, currency, width, height, fixed, onPersonPress, playful, onHold }) => {
  const reduceMotion = useReduceMotion();
  const { circles, height: used } = useMemo(() => circleLayout(people, width, height), [people, width, height]);
  const alive = useIsFocused();
  const mine = circles.find((c) => c.me);
  const others = circles.filter((c) => !c.me);
  const allSettled = others.length > 0 && !others.some(isOpen);
  const largest = others.reduce<PlacedCircle | undefined>((a, b) => (!a || b.r > a.r ? b : a), undefined);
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
        <Bubble
          key={c.id}
          circle={shift ? { ...c, y: c.y + shift } : c}
          currency={currency}
          onPress={onPersonPress}
          watch={watch}
          focus={shiftDown(c.me ? largest : mine, shift)}
          resting={c.me ? allSettled : !isOpen(c)}
          alive={alive}
        />
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  // Sized like the circle itself: VoiceOver skips anything inside a box with no size.
  bubble: { position: 'absolute' },
  target: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  disc: { position: 'absolute', width: BASE, height: BASE, borderRadius: BASE / 2, overflow: 'hidden' },
  name: { fontSize: 14, lineHeight: 18, fontWeight: fontWeights.medium },
  nameAlone: { fontSize: 15, lineHeight: 20, fontWeight: fontWeights.semibold },
  amount: { ...display.bold, fontVariant: ['tabular-nums'] },
});
