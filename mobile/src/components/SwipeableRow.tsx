import { Icon, IconName } from './ui/Icon';
import React, { useEffect, useCallback, useRef } from 'react';
import { Animated, Dimensions, PanResponder, PanResponderGestureState, StyleSheet, View } from 'react-native';
import { fontSizes, radii, spacing, useThemeColors, project, rubberband, spring, springs, useReduceMotion } from '../theme';
import { AppText } from './AppText';

/** Read when needed: a folding phone changes it. */
const screenWidth = () => Dimensions.get('window').width;
const SWIPE_THRESHOLD = 70;

interface SwipeableRowProps {
  children: React.ReactNode;
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  leftActionLabel?: string;
  rightActionLabel?: string;
  leftActionColor?: string;
  rightActionColor?: string;
  leftActionIcon?: IconName;
  rightActionIcon?: IconName;
  disabled?: boolean;
}

export const SwipeableRow: React.FC<SwipeableRowProps> = ({
  children,
  onSwipeLeft,
  onSwipeRight,
  leftActionLabel,
  rightActionLabel,
  leftActionColor,
  rightActionColor,
  leftActionIcon = 'trash',
  rightActionIcon = 'check-circle',
  disabled = false,
}) => {
  const colors = useThemeColors();
  const reduceMotion = useReduceMotion();
  const reduceMotionRef = useRef(reduceMotion);
  reduceMotionRef.current = reduceMotion;
  const translateX = useRef(new Animated.Value(0)).current;
  const isSwipingRef = useRef(false);
  const gestureStartX = useRef(0);
  // Live position. JS-driven on purpose so a grab mid-spring starts exactly where the row is.
  const positionRef = useRef(0);
  useEffect(() => {
    const id = translateX.addListener(({ value }) => { positionRef.current = value; });
    return () => translateX.removeListener(id);
  }, [translateX]);

  const finalLeftActionColor = leftActionColor !== undefined && Object.values(colors).some(token => token === leftActionColor) ? leftActionColor : colors.danger;
  const finalRightActionColor = rightActionColor !== undefined && Object.values(colors).some(token => token === rightActionColor) ? rightActionColor : colors.primary;

  // Refs for latest callback values
  const callbacksRef = useRef({ onSwipeLeft, onSwipeRight, disabled });
  callbacksRef.current = { onSwipeLeft, onSwipeRight, disabled };

  const animateTo = useCallback((toValue: number, velocity = 0, onComplete?: () => void) => {
    if (reduceMotionRef.current) {
      translateX.setValue(toValue);
      onComplete?.();
      return;
    }
    Animated.spring(translateX, spring(velocity ? springs.momentum : springs.ui, { toValue, velocity, useNativeDriver: false }))
      .start(({ finished }) => { if (finished) onComplete?.(); });
  }, [translateX]);

  const resetPosition = useCallback((velocity = 0) => {
    isSwipingRef.current = false;
    animateTo(0, velocity);
  }, [animateTo]);

  const panResponder = useRef(
    PanResponder.create({
      // Immediately claim when touch starts if we're already swiping
      onStartShouldSetPanResponder: () => false,

      // Check if we should capture this gesture
      onMoveShouldSetPanResponder: (_, gs) => {
        if (callbacksRef.current.disabled) return false;
        // Only claim if horizontal movement is dominant
        const isHorizontal = Math.abs(gs.dx) > Math.abs(gs.dy) * 1.2;
        const hasMoved = Math.abs(gs.dx) > 8;
        return isHorizontal && hasMoved;
      },

      // Capture gesture more aggressively for horizontal swipes
      onMoveShouldSetPanResponderCapture: (_, gs) => {
        if (callbacksRef.current.disabled) return false;
        const isStrongHorizontal = Math.abs(gs.dx) > Math.abs(gs.dy) * 2;
        const hasMovedEnough = Math.abs(gs.dx) > 15;
        return isStrongHorizontal && hasMovedEnough;
      },

      onPanResponderGrant: () => {
        isSwipingRef.current = true;
        translateX.stopAnimation();
        gestureStartX.current = positionRef.current;
      },

      onPanResponderMove: (_, gs: PanResponderGestureState) => {
        if (callbacksRef.current.disabled) return;

        let dx = gestureStartX.current + gs.dx;
        const { onSwipeLeft: swLeft, onSwipeRight: swRight } = callbacksRef.current;

        // Block if no handler
        if (dx < 0 && !swLeft) dx = 0;
        if (dx > 0 && !swRight) dx = 0;

        // Follow the finger to the action threshold, then progressively resist.
        if (Math.abs(dx) > SWIPE_THRESHOLD) {
          dx = Math.sign(dx) * (SWIPE_THRESHOLD + rubberband(Math.abs(dx) - SWIPE_THRESHOLD, screenWidth()));
        }

        translateX.setValue(dx);
      },

      onPanResponderRelease: (_, gs: PanResponderGestureState) => {
        if (callbacksRef.current.disabled) {
          resetPosition();
          return;
        }

        const velocity = gs.vx * 1000;
        // Snappier deceleration than scrolling (0.99): a short flick should not fire a destructive action.
        const landing = positionRef.current + project(velocity, 0.99);
        const { onSwipeLeft: swLeft, onSwipeRight: swRight } = callbacksRef.current;
        const action = landing < -SWIPE_THRESHOLD ? swLeft : landing > SWIPE_THRESHOLD ? swRight : undefined;

        if (action) {
          animateTo(landing < 0 ? -screenWidth() : screenWidth(), velocity, () => {
            action();
            translateX.setValue(0);
            isSwipingRef.current = false;
          });
        } else {
          resetPosition(velocity);
        }
      },

      onPanResponderTerminate: () => {
        resetPosition();
      },

      // Don't let parent take over once we've started
      onPanResponderTerminationRequest: () => !isSwipingRef.current,
    })
  ).current;

  // Interpolations
  const leftOpacity = translateX.interpolate({
    inputRange: [-SWIPE_THRESHOLD * 1.5, -20, 0],
    outputRange: [1, 0.3, 0],
    extrapolate: 'clamp',
  });

  const rightOpacity = translateX.interpolate({
    inputRange: [0, 20, SWIPE_THRESHOLD * 1.5],
    outputRange: [0, 0.3, 1],
    extrapolate: 'clamp',
  });

  return (
    <View style={styles.container}>
      {/* Background actions */}
      <View style={styles.actionsContainer} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {onSwipeLeft && (
          <Animated.View
            style={[
              styles.actionLeft,
              {
                backgroundColor: colors.dangerSoft,
                opacity: leftOpacity,

              },
            ]}
          >
            <Icon name={leftActionIcon} size={22} color={finalLeftActionColor} />
            {leftActionLabel && <AppText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.4} style={[styles.label, { color: finalLeftActionColor }]}>{leftActionLabel}</AppText>}
          </Animated.View>
        )}
        {onSwipeRight && (
          <Animated.View
            style={[
              styles.actionRight,
              {
                backgroundColor: colors.primaryUltraSoft,
                opacity: rightOpacity,

              },
            ]}
          >
            <Icon name={rightActionIcon} size={22} color={finalRightActionColor} />
            {rightActionLabel && <AppText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.4} style={[styles.label, { color: finalRightActionColor }]}>{rightActionLabel}</AppText>}
          </Animated.View>
        )}
      </View>

      {/* Main content */}
      <Animated.View
        {...panResponder.panHandlers}
        accessibilityActions={disabled ? [] : [
          ...(onSwipeLeft ? [{ name: 'swipeLeft', label: leftActionLabel }] : []),
          ...(onSwipeRight ? [{ name: 'swipeRight', label: rightActionLabel }] : []),
        ]}
        onAccessibilityAction={({ nativeEvent }) => {
          if (disabled) return;
          if (nativeEvent.actionName === 'swipeLeft') onSwipeLeft?.();
          if (nativeEvent.actionName === 'swipeRight') onSwipeRight?.();
        }}
        style={{ transform: [{ translateX }] }}
      >
        {children}
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    overflow: 'hidden',
  },
  actionsContainer: {
    ...StyleSheet.absoluteFill,
  },
  actionLeft: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: '50%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingRight: spacing.lg,
    gap: spacing.xs,
    borderRadius: radii.sm,
  },
  actionRight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: '50%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingLeft: spacing.lg,
    gap: spacing.xs,
    borderRadius: radii.sm,
  },
  label: {
    flexShrink: 1,
    fontSize: fontSizes.sm,
    fontWeight: '600',
  },
});
