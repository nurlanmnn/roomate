import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  KeyboardAvoidingView,
  LayoutChangeEvent,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { project, radii, rubberband, spring, springs, useReduceMotion, useThemeColors } from '../../theme';

type BottomSheetModalProps = {
  visible: boolean;
  /** Called when the person dismisses the sheet (scrim tap, drag down, back button). */
  onClose: () => void;
  children: React.ReactNode;
  /** Sheet surface style, e.g. `{ height: '90%' }`. Background and top corners are provided. */
  style?: StyleProp<ViewStyle>;
  /** Accessibility label for the scrim's close action. */
  closeLabel?: string;
  /** Wrap in a KeyboardAvoidingView (forms). Default true. */
  avoidKeyboard?: boolean;
  /** Called once the exit animation has finished and the modal is gone. */
  onDismissed?: () => void;
};

const FADE_MS = 200;

/**
 * Bottom sheet with iOS sheet physics:
 * - The scrim fades while the sheet rises on a critically damped spring (the RN `slide`
 *   animation slides the dimming layer up with the sheet, which no Apple sheet does).
 * - The grabber and header drag the sheet 1:1, rubber-band upward, and on release the
 *   sheet projects the flick and either dismisses or settles, carrying the finger's velocity.
 * - It leaves the way it came in (downward), and under Reduce Motion it cross-fades instead.
 */
export const BottomSheetModal: React.FC<BottomSheetModalProps> = ({
  visible,
  onClose,
  children,
  style,
  closeLabel,
  avoidKeyboard = true,
  onDismissed,
}) => {
  const colors = useThemeColors();
  const reduceMotion = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  const [height, setHeight] = useState(Dimensions.get('window').height);
  const heightRef = useRef(height);
  const translateY = useRef(new Animated.Value(Dimensions.get('window').height)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const openedRef = useRef(false);
  const closingRef = useRef(false);
  const reduceRef = useRef(reduceMotion);
  reduceRef.current = reduceMotion;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onDismissedRef = useRef(onDismissed);
  onDismissedRef.current = onDismissed;

  const finish = () => {
    closingRef.current = false;
    openedRef.current = false;
    setMounted(false);
    onDismissedRef.current?.();
  };

  const animateOut = (velocity = 0) => {
    if (closingRef.current) return;
    closingRef.current = true;
    if (reduceRef.current) {
      Animated.timing(fade, { toValue: 0, duration: FADE_MS, easing: Easing.out(Easing.quad), useNativeDriver: true })
        .start(finish);
      return;
    }
    const spec = velocity > 0 ? springs.momentum : springs.ui;
    Animated.spring(
      translateY,
      spring(spec, { toValue: heightRef.current, velocity, useNativeDriver: false }),
    ).start(({ finished }) => finished && finish());
  };

  const animateIn = () => {
    openedRef.current = true;
    if (reduceRef.current) {
      translateY.setValue(0);
      fade.setValue(0);
      Animated.timing(fade, { toValue: 1, duration: FADE_MS, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
      return;
    }
    fade.setValue(1);
    Animated.spring(translateY, spring(springs.ui, { toValue: 0, useNativeDriver: false })).start();
  };

  useEffect(() => {
    if (visible) {
      closingRef.current = false;
      setMounted(true);
      // Re-opened while still animating out: spring back up from the live position.
      if (openedRef.current) animateIn();
    } else if (mounted) {
      animateOut();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const onLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (h > 0 && Math.abs(h - heightRef.current) > 1) {
      heightRef.current = h;
      setHeight(h);
    }
    if (!openedRef.current && visible) {
      if (!reduceRef.current) translateY.setValue(h);
      animateIn();
    }
  };

  // Live on-screen position. The sheet's position is JS-driven on purpose: a grab mid-animation
  // must start from exactly where the sheet is, and native-driven values don't report back.
  const positionRef = useRef(Dimensions.get('window').height);
  const grabStartRef = useRef(0);
  useEffect(() => {
    const id = translateY.addListener(({ value }) => {
      positionRef.current = value;
    });
    return () => translateY.removeListener(id);
  }, [translateY]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 10 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2,
        // Once the sheet has the drag, an inner scroll view can't steal it mid-gesture.
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          // Catch the sheet where it is, even mid-animation; never jump to the target.
          translateY.stopAnimation();
          grabStartRef.current = positionRef.current;
        },
        onPanResponderMove: (_, g) => {
          if (reduceRef.current) return;
          // 1:1 downward; resist progressively above the resting point.
          const y = grabStartRef.current + g.dy;
          translateY.setValue(y >= 0 ? y : -rubberband(-y, heightRef.current));
        },
        onPanResponderRelease: (_, g) => {
          if (reduceRef.current) return;
          const velocity = g.vy * 1000;
          const landing = positionRef.current + project(velocity);
          if (landing > heightRef.current / 2) {
            onCloseRef.current();
            animateOut(Math.max(velocity, 0));
          } else {
            Animated.spring(translateY, spring(springs.momentum, { toValue: 0, velocity, useNativeDriver: false })).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateY, spring(springs.ui, { toValue: 0, useNativeDriver: false })).start();
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const scrimOpacity = reduceMotion
    ? fade
    : translateY.interpolate({ inputRange: [0, Math.max(height, 1)], outputRange: [1, 0], extrapolate: 'clamp' });

  const requestClose = () => {
    onCloseRef.current();
    animateOut();
  };

  const body = (
    <View style={styles.column} pointerEvents="box-none">
      <Animated.View
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.shadowStrong, opacity: scrimOpacity }]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={requestClose}
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
        />
      </Animated.View>
      <Animated.View
        {...pan.panHandlers}
        onLayout={onLayout}
        accessibilityViewIsModal
        style={[
          styles.sheet,
          { backgroundColor: colors.background },
          style,
          reduceMotion ? { opacity: fade } : { transform: [{ translateY }] },
        ]}
      >
        <View style={styles.grabberZone} accessible={false}>
          <View style={[styles.grabber, { backgroundColor: colors.border }]} />
        </View>
        {children}
      </Animated.View>
    </View>
  );

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={requestClose}>
      {avoidKeyboard ? (
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {body}
        </KeyboardAvoidingView>
      ) : (
        body
      )}
    </Modal>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  column: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    overflow: 'hidden',
  },
  grabberZone: { alignItems: 'center', paddingTop: 6, paddingBottom: 2 },
  grabber: { width: 36, height: 5, borderRadius: 2.5 },
});
