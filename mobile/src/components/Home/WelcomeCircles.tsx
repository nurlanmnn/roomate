import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { AppText } from '../AppText';
import { Circles } from './Circles';
import { fontWeights, radii, spacing, spring, useReduceMotion, useThemeColors } from '../../theme';
import { formatCurrency } from '../../utils/formatCurrency';
import { useLanguage } from '../../context/LanguageContext';
import type { CirclePerson } from '../../utils/circleLayout';

type Scene = { caption: string; cost?: number; people: CirclePerson[] };

/** Positive: they owe you. */
const household = (leo: number, mia: number, sam: number): CirclePerson[] => [
  { id: 'you', name: 'You', me: true },
  ...([['Leo', leo, 1], ['Mia', mia, 0], ['Sam', sam, 2]] as const).map(([name, open, hue]) => ({ id: name, name, hue, amount: Math.abs(open), owedToMe: open > 0 })),
];

/** One evening in a household of four: groceries split four ways, then dinner for you and Leo. */
const SCENES: Scene[] = [
  { caption: 'home.settledHero', people: household(0, 0, 0) },
  { caption: 'auth.landingGroceries', cost: 48, people: household(12, 12, 12) },
  { caption: 'auth.landingDinner', cost: 96, people: household(-36, 12, 12) },
];

const SCENE_MS = 3600;
/** Nothing to read while everyone is settled. */
const SETTLED_MS = 2200;
/** The caption lands this long before the circles react to it. */
const LANDING_MS = 220;
const CAPTION_SPACE = 60;

/** The welcome screen's picture: a short story that repeats, with circles that make way for a finger. */
export const WelcomeCircles: React.FC<{ currency: string }> = ({ currency }) => {
  const colors = useThemeColors();
  const { t } = useLanguage();
  const { width, height: windowHeight } = useWindowDimensions();
  const height = windowHeight < 740 ? 176 : 270;
  const reduceMotion = useReduceMotion();
  const focused = useIsFocused();

  const [caption, setCaption] = useState(0);
  const [scene, setScene] = useState(0);
  const [held, setHeld] = useState(false);
  const drop = useRef(new Animated.Value(1)).current;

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
    const land = setTimeout(() => setScene(caption), LANDING_MS);
    return () => clearTimeout(land);
  }, [caption, reduceMotion, drop]);

  // Without motion: the one picture that shows both directions.
  useEffect(() => {
    if (!reduceMotion) return;
    setCaption(SCENES.length - 1);
    setScene(SCENES.length - 1);
    drop.setValue(1);
  }, [reduceMotion, drop]);

  const { caption: captionKey, cost } = SCENES[caption];

  return (
    <View style={styles.box}>
      <Animated.View
        pointerEvents="none"
        style={[styles.captionRow, {
          opacity: drop.interpolate({ inputRange: [0, 0.4], outputRange: [0, 1], extrapolate: 'clamp' }),
          transform: [{ translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }],
        }]}
      >
        <View style={[styles.caption, { backgroundColor: colors.tint }]}>
          <AppText style={[styles.captionText, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.2}>
            {t(captionKey, cost ? { amount: formatCurrency(cost, currency) } : undefined)}
          </AppText>
        </View>
      </Animated.View>
      <Circles people={SCENES[scene].people} currency={currency} width={width - spacing.xl * 2} height={height} fixed playful onHold={setHeld} />
    </View>
  );
};

const styles = StyleSheet.create({
  box: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl },
  captionRow: { height: CAPTION_SPACE, alignItems: 'center' },
  caption: { minHeight: 40, justifyContent: 'center', paddingHorizontal: spacing.lg, borderRadius: radii.pill },
  captionText: { fontSize: 16, lineHeight: 22, fontWeight: fontWeights.semibold },
});
