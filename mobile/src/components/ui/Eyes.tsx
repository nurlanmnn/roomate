import React from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

type Axis = number | Animated.Value;

type EyesProps = {
  /** Radius of one eye. */
  size: number;
  /** Where they look: -1 to 1 each way. */
  x?: Axis;
  y?: Axis;
  /** 1 open, 0 shut: a blink. */
  lid?: Axis;
  /** Resting: nothing is owed. */
  closed?: boolean;
  /** Colour of the closed lids. */
  ink: string;
};

/** How far a pupil can go without leaving the eye, and its size, both against the eye's radius. */
const TRAVEL = 0.42;
const PUPIL = 0.56;

/** The two dots of the logo, looking around. Decoration: what they say is always written beside them. */
export const Eyes: React.FC<EyesProps> = ({ size, x = 0, y = 0, lid = 1, closed, ink }) => {
  const d = size * 2;
  const gap = size * 0.34;
  if (closed) {
    const line = Math.max(1.6, size * 0.28);
    const width = d * 2 + gap;
    const lidAt = (left: number) => `M${left + line / 2} ${size * 0.7} Q${left + size} ${size * 1.75} ${left + d - line / 2} ${size * 0.7}`;
    return (
      <Svg width={width} height={d} viewBox={`0 0 ${width} ${d}`}>
        <Path d={`${lidAt(0)} ${lidAt(d + gap)}`} stroke={ink} strokeWidth={line} strokeLinecap="round" fill="none" />
      </Svg>
    );
  }
  const pupil = size * PUPIL;
  const eye = (
    <Animated.View style={[styles.eye, { width: d, height: d, borderRadius: size, transform: [{ scaleY: lid }] }]}>
      <Animated.View
        style={[styles.pupil, {
          width: pupil * 2, height: pupil * 2, borderRadius: pupil,
          transform: [{ translateX: Animated.multiply(x, size * TRAVEL) }, { translateY: Animated.multiply(y, size * TRAVEL) }],
        }]}
      />
    </Animated.View>
  );
  return <View style={{ flexDirection: 'row', gap }}>{eye}{eye}</View>;
};

const styles = StyleSheet.create({
  // The same in light and dark: eyes are white.
  eye: { backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  pupil: { backgroundColor: '#10151F' },
});
