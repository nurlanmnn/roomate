import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated } from 'react-native';

/**
 * Motion tokens, after Apple's "Designing Fluid Interfaces".
 *
 * Springs are described the way UIKit/SwiftUI describe them: a damping ratio (1 = no overshoot,
 * below 1 = bounce) and a response in seconds (lower = snappier; not a duration). `spring()`
 * converts that to the mass/stiffness/damping RN's Animated expects.
 *
 * Rules of thumb:
 * - Default UI motion is critically damped (`springs.ui`). Nothing bounces unless a gesture
 *   threw it there (`springs.momentum`).
 * - Gesture-driven motion always hands the release velocity to the spring (units per second;
 *   PanResponder's vx/vy are px per ms, so multiply by 1000).
 * - Always animate from the live value; never lock input while something settles.
 */
export type SpringSpec = { dampingRatio: number; response: number };

export const springs = {
  /** Standard UI move: no overshoot. */
  ui: { dampingRatio: 1, response: 0.35 },
  /** Press-in / press-out on controls: quick, no overshoot. */
  press: { dampingRatio: 1, response: 0.2 },
  /** A sheet or drawer released by a gesture that carried momentum. */
  momentum: { dampingRatio: 0.8, response: 0.3 },
} as const satisfies Record<string, SpringSpec>;

/** Add to a spring that leaves the screen: it counts as gone at the edge instead of after a slow unseen tail. */
export const LEAVING = { restDisplacementThreshold: 8, restSpeedThreshold: 200 };

/** Animated.spring config for a damping ratio / response pair (mass 1). */
export const spring = (
  spec: SpringSpec,
  extra: Partial<Animated.SpringAnimationConfig> & { toValue: number },
): Animated.SpringAnimationConfig => {
  const stiffness = Math.pow((2 * Math.PI) / spec.response, 2);
  const damping = (4 * Math.PI * spec.dampingRatio) / spec.response;
  return {
    mass: 1,
    stiffness,
    damping,
    restDisplacementThreshold: 0.5,
    restSpeedThreshold: 0.5,
    useNativeDriver: true,
    ...extra,
  };
};

/** Scale a pressed control sinks to. */
export const PRESS_SCALE = 0.97;

/**
 * Where a flick would come to rest (UIScrollView deceleration). `velocity` in px/s.
 * Decide commit vs. cancel by which target is nearest this point, not by a distance threshold.
 */
export const project = (velocity: number, decelerationRate = 0.998) =>
  ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);

/** Progressive resistance past an edge instead of a hard stop. */
export const rubberband = (overshoot: number, dimension: number, c = 0.55) =>
  (overshoot * dimension * c) / (dimension + c * Math.abs(overshoot));

/** Live "Reduce Motion" setting. Swap springs and slides for short cross-fades when true. */
export const useReduceMotion = () => {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => mounted && setEnabled(v));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setEnabled);
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);
  return enabled;
};

/** Live "Reduce Transparency" setting. Use opaque surfaces instead of blur when true. */
export const useReduceTransparency = () => {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceTransparencyEnabled().then((v) => mounted && setEnabled(v));
    const sub = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setEnabled);
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);
  return enabled;
};
