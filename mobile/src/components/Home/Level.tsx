import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { AppText } from '../AppText';
import { Avatar } from '../ui/Avatar';
import { PressableScale } from '../ui/PressableScale';
import { fontWeights, spring, useReduceMotion, useThemeColors } from '../../theme';
import { formatCurrency } from '../../utils/formatCurrency';
import { useLanguage } from '../../context/LanguageContext';
import { LevelPerson, levelRise, placePeople } from '../../utils/levelLayout';

const HEIGHT = 226;
/** Resting height of the middle of the line. */
const MIDDLE = 104;
const AVATAR = 48;
/** The drawing runs past both screen edges so a tilted end never shows. */
const BLEED = 60;
const FIELD = 420;

type LevelProps = {
  people: LevelPerson[];
  /** Spread along the flat line when nothing is open; an even number keeps the middle clear. */
  settledPeople: { id: string; name: string; avatar?: string }[];
  currency?: string | null;
  onPersonPress?: (id: string) => void;
  /** The signed-in user, who may sit on the line but has no page of their own. */
  myId?: string;
};

type Spot = { id: string; name: string; avatar?: string; x: number; amount?: number; owedToMe?: boolean };

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/**
 * The household's balance as a level: it tips down towards the people you owe and lies flat
 * when everyone is settled. Each person opens their own page; the drawing itself is decorative.
 */
export const Level: React.FC<LevelProps> = ({ people, settledPeople, currency, onPersonPress, myId }) => {
  const colors = useThemeColors();
  const { t } = useLanguage();
  const { width } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const rise = levelRise(people);
  const tilt = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) {
      tilt.setValue(rise);
      return;
    }
    const move = Animated.spring(tilt, spring({ dampingRatio: 0.72, response: 0.7 }, { toValue: rise }));
    move.start();
    return () => move.stop();
  }, [rise, reduceMotion, tilt]);

  const { placed } = placePeople(people, width);
  const flat = placed.length === 0;
  const spots: Spot[] = flat
    ? settledPeople.map((p, i, all) => ({ ...p, x: Math.round((width * (i + 1)) / (all.length + 1)) }))
    : placed;
  const labelWidth = flat ? Math.round(width / (spots.length + 1)) : placed.length > 2 ? Math.round(width * 0.225) : Math.min(132, Math.round(width * 0.38));

  const span = width + BLEED * 2;
  // For slopes this shallow, rise / width is the angle in radians.
  const rotate = tilt.interpolate({
    inputRange: [-width, width],
    outputRange: ['1rad', '-1rad'],
  });

  return (
    <View style={[styles.box, flat && styles.boxFlat]} pointerEvents="box-none">
      {/* Twice the field height, so the rotation centre is the middle of the line. */}
      <Animated.View pointerEvents="none" style={[styles.drawing, { width: span, left: -BLEED, top: MIDDLE - FIELD, transform: [{ rotate }] }]}>
        <Svg width={span} height={FIELD * 2}>
          <Path d={`M0 ${FIELD}H${span}V${FIELD * 2}H0Z`} fill={colors.tint} />
          <Path d={`M0 ${FIELD}H${span}`} stroke={colors.primary} strokeWidth={2.5} />
          <Circle cx={span / 2} cy={FIELD} r={5} fill={colors.primary} />
        </Svg>
      </Animated.View>
      {spots.map((p) => {
        const open = p.amount === undefined ? null : { amount: p.amount, owedToMe: Boolean(p.owedToMe) };
        const y = Animated.multiply(tilt, (width / 2 - p.x) / width);
        return (
          <Animated.View
            key={p.id}
            style={[styles.person, { width: labelWidth, left: p.x - labelWidth / 2, transform: [{ translateY: y }] }]}
          >
            <PressableScale
              onPress={() => onPersonPress?.(p.id)}
              disabled={!onPersonPress || p.id === myId}
              accessibilityRole="button"
              accessibilityLabel={open ? t(open.owedToMe ? 'home.owesYouLine' : 'home.youOweLine', { name: p.name, amount: formatCurrency(open.amount, currency) }) : p.name}
              style={styles.target}
            >
            <Avatar name={p.name} uri={p.avatar} size={AVATAR} />
            <AppText style={[styles.name, { color: colors.textSecondary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.2}>
              {open ? t(open.owedToMe ? 'home.fromPerson' : 'home.toPerson', { name: firstName(p.name) }) : firstName(p.name)}
            </AppText>
            {open ? (
              <AppText
                style={[styles.amount, { color: open.owedToMe ? colors.owed : colors.owe }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.6}
                maxFontSizeMultiplier={1.2}
              >
                {formatCurrency(open.amount, currency)}
              </AppText>
            ) : null}
            </PressableScale>
          </Animated.View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  box: { height: HEIGHT, overflow: 'hidden' },
  boxFlat: { height: 176 },
  drawing: { position: 'absolute', height: FIELD * 2 },
  person: { position: 'absolute', top: MIDDLE - AVATAR - 1 },
  target: { alignItems: 'center' },
  name: { fontSize: 14, lineHeight: 18, marginTop: 20 },
  amount: { fontSize: 18, lineHeight: 23, fontWeight: fontWeights.semibold, fontVariant: ['tabular-nums'] },
});
