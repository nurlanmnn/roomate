import React, { useRef, useState } from 'react';
import { Animated, GestureResponderEvent, Pressable, PressableProps, StyleProp, ViewStyle } from 'react-native';
import { PRESS_SCALE, spring, springs, useReduceMotion } from '../../theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type PressableScaleProps = Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
  children?: React.ReactNode | ((state: { pressed: boolean }) => React.ReactNode);
  /** How far the control sinks while held. Defaults to 0.97. */
  pressedScale?: number;
};

/**
 * Pressable that sinks on touch-down (not on release) and springs back from wherever it is,
 * so rapid taps never jump. Use for buttons, chips and cards; list rows keep their highlight.
 * Under Reduce Motion only the caller's pressed style applies.
 */
export const PressableScale: React.FC<PressableScaleProps> = ({
  style,
  pressedScale = PRESS_SCALE,
  onPressIn,
  onPressOut,
  disabled,
  children,
  ...rest
}) => {
  const reduceMotion = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const [pressed, setPressed] = useState(false);

  // Retargets from the live value (no stop() first), so a quick re-press never jumps.
  const to = (value: number) => Animated.spring(scale, spring(springs.press, { toValue: value })).start();

  const handleIn = (e: GestureResponderEvent) => {
    setPressed(true);
    if (!reduceMotion && !disabled) to(pressedScale);
    onPressIn?.(e);
  };
  const handleOut = (e: GestureResponderEvent) => {
    setPressed(false);
    if (!reduceMotion) to(1);
    onPressOut?.(e);
  };

  const state = { pressed };
  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={handleIn}
      onPressOut={handleOut}
      style={[typeof style === 'function' ? style(state) : style, { transform: [{ scale }] }]}
    >
      {typeof children === 'function' ? children(state) : children}
    </AnimatedPressable>
  );
};
