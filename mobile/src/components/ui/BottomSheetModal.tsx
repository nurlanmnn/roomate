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
import { SafeAreaProvider, useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReportPopup } from '../../hooks/useOpenPopups';
import { PaperContext, LEAVING, project, radii, rubberband, spacing, spring, springs, useReduceMotion, useThemeColors } from '../../theme';
import { ClearOfWindowButtons } from '../ClearOfWindowButtons';
import { usePageLayout } from '../../hooks/usePageLayout';

/** Hands its child the room there is: what the clock takes at the top, and the side margins. */
const Measured: React.FC<{ children: (room: { top: number; gutter: ViewStyle }) => React.ReactNode }> = ({ children }) => {
  const { top } = useSafeAreaInsets();
  const { gutter } = usePageLayout();
  return <>{children({ top, gutter })}</>;
};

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
/** Height of the draggable strip at the top of the sheet: grabber plus header. */
const DRAG_ZONE = 84;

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
  const colors = useThemeColors('paper');
  const frame = useSafeAreaFrame();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  useReportPopup(mounted);
  const [height, setHeight] = useState(Dimensions.get('window').height);
  const heightRef = useRef(height);
  const translateY = useRef(new Animated.Value(Dimensions.get('window').height)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const openedRef = useRef(false);
  const closingRef = useRef(false);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  /** Speed of the drag that is closing the sheet, carried into its exit. */
  const exitVelocityRef = useRef(0);
  const reduceRef = useRef(reduceMotion);
  reduceRef.current = reduceMotion;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onDismissedRef = useRef(onDismissed);
  onDismissedRef.current = onDismissed;

  // Callers often clear the edited item in the same update that hides the sheet. Keep showing
  // the last visible content while it leaves, so it doesn't blank out or change height.
  const lastChildrenRef = useRef(children);
  if (visible) lastChildrenRef.current = children;

  const dismissPending = useRef(false);
  const reportDismissed = () => {
    if (!dismissPending.current) return;
    dismissPending.current = false;
    onDismissedRef.current?.();
  };

  const finish = () => {
    closingRef.current = false;
    openedRef.current = false;
    setMounted(false);
    dismissPending.current = true;
    // iOS reports when the modal is really gone; opening another one before that can freeze the
    // screen. The timer covers a report that never comes.
    if (Platform.OS === 'ios') setTimeout(reportDismissed, 400);
    else reportDismissed();
  };

  const animateOut = (velocity = 0) => {
    if (closingRef.current) return;
    closingRef.current = true;
    if (reduceRef.current) {
      Animated.timing(fade, { toValue: 0, duration: FADE_MS, easing: Easing.out(Easing.quad), useNativeDriver: true })
        .start(({ finished }) => finished && finish());
      return;
    }
    const spec = velocity > 0 ? springs.momentum : springs.ui;
    Animated.spring(
      translateY,
      spring(spec, { toValue: heightRef.current, velocity, useNativeDriver: false, ...LEAVING }),
    ).start(({ finished }) => finished && finish());
  };

  const settleOpen = (velocity: number) =>
    Animated.spring(translateY, spring(springs.momentum, { toValue: 0, velocity, useNativeDriver: false })).start();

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
      animateOut(exitVelocityRef.current);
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
  const columnHeightRef = useRef(Dimensions.get('window').height);
  // Only the grabber and header drag the sheet, so it never competes with lists or pickers inside.
  const inDragZone = (pageY: number) => {
    const sheetTop = columnHeightRef.current - heightRef.current + positionRef.current;
    return pageY <= sheetTop + DRAG_ZONE;
  };
  useEffect(() => {
    const id = translateY.addListener(({ value }) => {
      positionRef.current = value;
    });
    return () => translateY.removeListener(id);
  }, [translateY]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        // RN's Modal claims any touch its children don't, and then never asks them about moves,
        // so the sheet has to claim header touches itself on touch-down.
        onStartShouldSetPanResponder: (e) => !closingRef.current && inDragZone(e.nativeEvent.pageY),
        onMoveShouldSetPanResponder: (e, g) =>
          !closingRef.current && inDragZone(e.nativeEvent.pageY - g.dy) && Math.abs(g.dy) > 10 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2,
        // Once the sheet has the drag, an inner scroll view can't steal it mid-gesture.
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          // Catch the sheet where it is, even mid-animation; never jump to the target.
          translateY.stopAnimation();
          grabStartRef.current = positionRef.current;
        },
        onPanResponderMove: (_, g) => {
          // Once closing, the exit spring owns the position (setValue would cancel it).
          if (reduceRef.current || closingRef.current) return;
          // 1:1 downward; resist progressively above the resting point.
          const y = grabStartRef.current + g.dy;
          translateY.setValue(y >= 0 ? y : -rubberband(-y, heightRef.current));
        },
        onPanResponderRelease: (_, g) => {
          if (reduceRef.current || closingRef.current) return;
          const velocity = g.vy * 1000;
          const landing = positionRef.current + project(velocity);
          if (landing > heightRef.current / 2) {
            exitVelocityRef.current = Math.max(velocity, 0);
            onCloseRef.current();
            // Refused: come back up.
            setTimeout(() => {
              exitVelocityRef.current = 0;
              if (visibleRef.current && !closingRef.current) settleOpen(0);
            }, 80);
          } else {
            settleOpen(velocity);
          }
        },
        onPanResponderTerminate: () => {
          if (reduceRef.current || closingRef.current) return;
          Animated.spring(translateY, spring(springs.ui, { toValue: 0, useNativeDriver: false })).start();
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const scrimOpacity = reduceMotion
    ? fade
    : translateY.interpolate({ inputRange: [0, Math.max(height, 1)], outputRange: [1, 0], extrapolate: 'clamp' });

  // The sheet leaves when `visible` turns false, so an owner can refuse (e.g. while it is saving).
  const requestClose = () => onCloseRef.current();

  const body = ({ top, gutter }: { top: number; gutter: ViewStyle }) => (
    <View
      // However tall its content, a sheet stops below the clock and its scroll view takes the rest.
      style={[styles.column, { paddingTop: top + spacing.xs }]}
      pointerEvents="box-none"
      onLayout={(e) => { columnHeightRef.current = e.nativeEvent.layout.height; }}
    >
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
        // A leaving sheet takes no taps, so a double-tap can't submit its form twice.
        pointerEvents={visible ? 'auto' : 'none'}
        accessibilityViewIsModal
        style={[
          styles.sheet,
          style,
          gutter,
          // After the caller's style, which is in the colours of the screen below.
          { backgroundColor: colors.background },
          reduceMotion ? { opacity: fade } : { transform: [{ translateY }] },
        ]}
      >
        <PaperContext.Provider value>
        <View style={styles.grabberZone} accessible={false}>
          <View style={[styles.grabber, { backgroundColor: colors.border }]} />
        </View>
        {visible ? children : lastChildrenRef.current}
        </PaperContext.Provider>
      </Animated.View>
      {/* From iOS 27 the keyboard is see-through and round-cornered: the sheet carries on behind it. */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.underKeyboard,
          gutter,
          { backgroundColor: colors.background },
          reduceMotion ? { opacity: fade } : { transform: [{ translateY }] },
        ]}
      />
    </View>
  );

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={requestClose} onDismiss={reportDismissed}>
      {/* A modal covers the whole screen, even when what opened it is a narrower sheet: it measures for itself. */}
      <SafeAreaProvider initialMetrics={{ frame, insets }}>
      <ClearOfWindowButtons sheet>
      {avoidKeyboard ? (
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Measured>{body}</Measured>
        </KeyboardAvoidingView>
      ) : (
        <Measured>{body}</Measured>
      )}
      </ClearOfWindowButtons>
      </SafeAreaProvider>
    </Modal>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  column: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    flexShrink: 1,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    overflow: 'hidden',
  },
  underKeyboard: { position: 'absolute', left: 0, right: 0, bottom: -500, height: 500 },
  grabberZone: { alignItems: 'center', paddingTop: 6, paddingBottom: 2 },
  grabber: { width: 36, height: 5, borderRadius: 2.5 },
});
