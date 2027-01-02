import React, { useEffect, useRef, useCallback } from 'react';
import { View, StyleSheet, Animated, Dimensions, PanResponder, PanResponderGestureState } from 'react-native';
import { Icon } from '../ui/Icon';
import { useThemeColors, spacing, fontSizes, LEAVING, project, rubberband, spring, springs } from '../../theme';
import { useLanguage } from '../../context/LanguageContext';
import { useShoppingMotion } from './useShoppingMotion';
import { AppText } from '../AppText';

/** Read when needed: a folding phone changes it. */
const screenWidth = () => Dimensions.get('window').width;
const SWIPE_THRESHOLD = 70;

interface ShoppingSwipeableRowProps {
  children: React.ReactNode;
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  disabled?: boolean;
}

export const ShoppingSwipeableRow: React.FC<ShoppingSwipeableRowProps> = ({
  children,
  onSwipeLeft,
  onSwipeRight,
  disabled = false,
}) => {
  const colors = useThemeColors();
  const { t } = useLanguage();
  const reduceMotion = useShoppingMotion();
  const reduceMotionRef = useRef(reduceMotion);
  reduceMotionRef.current = reduceMotion;
  const translateX = useRef(new Animated.Value(0)).current;
  const isSwipingRef = useRef(false);
  const gestureStartX = useRef(0);
  // Live position. JS-driven on purpose so a grab mid-spring starts exactly where the row is.
  const positionRef = useRef(0);
  const returnTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => { if (returnTimerRef.current) clearTimeout(returnTimerRef.current); }, []);
  useEffect(() => {
    const id = translateX.addListener(({ value }) => { positionRef.current = value; });
    return () => translateX.removeListener(id);
  }, [translateX]);


  // Refs for latest callback values
  const callbacksRef = useRef({ onSwipeLeft, onSwipeRight, disabled });
  callbacksRef.current = { onSwipeLeft, onSwipeRight, disabled };

  const animateTo = useCallback((toValue: number, velocity = 0, onComplete?: () => void) => {
    if (reduceMotionRef.current) {
      translateX.setValue(toValue);
      onComplete?.();
      return;
    }
    Animated.spring(translateX, spring(velocity ? springs.momentum : springs.ui, { toValue, velocity, useNativeDriver: false, ...(toValue ? LEAVING : null) }))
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
        if (landing < -SWIPE_THRESHOLD && swLeft) {
          // Deleting asks first, so the row goes back while the question is up.
          resetPosition(velocity);
          swLeft();
        } else if (landing > SWIPE_THRESHOLD && swRight) {
          animateTo(screenWidth(), velocity, () => {
            isSwipingRef.current = false;
            swRight();
            // The row is moved away while off screen. If it turns out to stay, bring it back.
            returnTimerRef.current = setTimeout(() => animateTo(0), 900);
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
                backgroundColor: colors.tint,
                opacity: leftOpacity,
              },
            ]}
          >
            <Icon name="trash" size={22} color={colors.textSecondary} />
            <AppText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.4} style={[styles.label, { color: colors.textSecondary }]}>{t('common.delete')}</AppText>
          </Animated.View>
        )}
        {onSwipeRight && (
          <Animated.View
            style={[
              styles.actionRight,
              {
                backgroundColor: colors.tint,
                opacity: rightOpacity,
              },
            ]}
          >
            <Icon name="check-circle" size={22} color={colors.primary} />
            <AppText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.4} style={[styles.label, { color: colors.primary }]}>{t('shopping.completed')}</AppText>
          </Animated.View>
        )}
      </View>

      {/* Main content */}
      <Animated.View
        {...panResponder.panHandlers}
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
  },
  label: {
    flexShrink: 1,
    fontSize: fontSizes.sm,
    fontWeight: '600',
  },
});
