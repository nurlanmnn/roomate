import React, { useEffect, useRef, useState } from 'react';
import { Animated, Keyboard, PanResponder, type PanResponderGestureState, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, IconName } from '../components/ui/Icon';
import { PressableScale } from '../components/ui/PressableScale';
import { useLanguage } from '../context/LanguageContext';
import { usePageLayout } from '../hooks/usePageLayout';
import { useTabBarSpace } from '../hooks/useTabBarSpace';
import { project, rubberband, spacing, spring, springs, TAB_BAR_SIZE, useReduceMotion, useThemeColors } from '../theme';

const ICONS: Record<string, IconName> = { Home: 'home', Expenses: 'money', Shopping: 'bag', Calendar: 'calendar' };

const ADD_LABEL: Record<string, string> = {
  Shopping: 'shopping.addItem',
  Calendar: 'calendar.addEvent',
};

const TAB_WIDTH = 58;
const PILL_PADDING = 5;
/** Between the tabs and the add button when they stand in the clock's strip. */
const RAIL_GAP = spacing.md;

const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max);

/**
 * The highlight behind the selected tab. It glides to a tapped tab, and sliding a finger along the
 * bar carries it; the tab under it opens on release.
 */
const useSlidingHighlight = (
  index: number, count: number, open: (index: number) => void,
  /** Upright bars slide up and down. `start` is where the pill begins on screen, along the bar. */
  { upright, start }: { upright: boolean; start: number },
) => {
  const firstCenter = start + PILL_PADDING + TAB_WIDTH / 2;
  const reduceMotion = useReduceMotion();
  const x = useRef(new Animated.Value(index * TAB_WIDTH)).current;
  // Gap between highlight and finger when a slide starts; springs to 0 so it catches up instead of jumping.
  const gap = useRef(new Animated.Value(0)).current;
  const live = useRef(index * TAB_WIDTH);
  const target = useRef(index);
  const [hovered, setHovered] = useState<number | null>(null);

  const settle = (next: number, velocity = 0) => {
    target.current = next;
    if (reduceMotion) {
      gap.setValue(0);
      x.setValue(next * TAB_WIDTH);
    } else {
      Animated.spring(x, spring(velocity ? springs.momentum : springs.ui, { toValue: next * TAB_WIDTH, velocity })).start();
    }
  };

  useEffect(() => {
    const id = x.addListener(({ value }) => {
      live.current = value;
    });
    return () => x.removeListener(id);
  }, [x]);

  // A tab opened by a tap, a notification or a link. After a slide the spring is already on its way.
  useEffect(() => {
    if (target.current !== index) settle(index);
  }, [index]);

  const last = (count - 1) * TAB_WIDTH;
  const follow = (finger: number) => {
    const raw = finger - firstCenter;
    const inside = clamp(raw, last);
    x.setValue(inside + rubberband(raw - inside, PILL_PADDING));
    setHovered(Math.round(inside / TAB_WIDTH));
  };

  const latest = useRef({ index, last, follow, settle, open, reduceMotion, upright, firstCenter });
  latest.current = { index, last, follow, settle, open, reduceMotion, upright, firstCenter };
  const along = (g: PanResponderGestureState) => (latest.current.upright ? g.moveY : g.moveX);

  const pan = useRef(
    PanResponder.create({
      // Taps stay with the tabs; a slide along the bar takes over.
      onMoveShouldSetPanResponderCapture: (_, g) => {
        const [with_, across] = latest.current.upright ? [g.dy, g.dx] : [g.dx, g.dy];
        return Math.abs(with_) > 6 && Math.abs(with_) > Math.abs(across);
      },
      onPanResponderGrant: (_, g) => {
        const from = live.current;
        const to = clamp(along(g) - latest.current.firstCenter, latest.current.last);
        x.stopAnimation();
        latest.current.follow(along(g));
        if (!latest.current.reduceMotion) {
          gap.setValue(from - to);
          Animated.spring(gap, spring(springs.press, { toValue: 0 })).start();
        }
      },
      onPanResponderMove: (_, g) => latest.current.follow(along(g)),
      onPanResponderRelease: (_, g) => {
        const { last: end, settle: go, open: openTab } = latest.current;
        const velocity = (latest.current.upright ? g.vy : g.vx) * 1000;
        const next = Math.round(clamp(along(g) - latest.current.firstCenter + project(velocity, 0.98), end) / TAB_WIDTH);
        setHovered(null);
        // No bounce at the ends, or the highlight would poke out of the bar.
        go(next, next === 0 || next * TAB_WIDTH === end ? 0 : velocity);
        openTab(next);
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderTerminate: () => {
        setHovered(null);
        latest.current.settle(latest.current.index);
      },
    }),
  ).current;

  return { offset: Animated.add(x, gap), hovered, panHandlers: pan.panHandlers };
};

/**
 * Four tabs in a floating pill, with the add button beside it. Screens scroll underneath. On iPhone Duo
 * they stand upright in the strip under the clock, and the page beside them keeps its full height.
 */
export const FloatingTabBar: React.FC<BottomTabBarProps> = ({ state, descriptors, navigation }) => {
  const colors = useThemeColors();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { height } = useSafeAreaFrame();
  const { gutter, rail } = usePageLayout();
  const space = useTabBarSpace();
  const current = state.routes[state.index].name;

  const open = (index: number) => {
    const route = state.routes[index];
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (state.index !== index && !event.defaultPrevented) navigation.navigate(route.name);
  };
  const bottom = Math.max(insets.bottom - 6, spacing.md);
  const pillLength = state.routes.length * TAB_WIDTH + PILL_PADDING * 2;
  const upright = rail > 0;
  // The keyboard covers a bar lying along the bottom, but an upright one would stick out above it.
  const [typing, setTyping] = React.useState(false);
  React.useEffect(() => {
    const shown = Keyboard.addListener('keyboardWillShow', () => setTyping(true));
    const hidden = Keyboard.addListener('keyboardWillHide', () => setTyping(false));
    return () => { shown.remove(); hidden.remove(); };
  }, []);
  const tucked = upright && typing;
  const { offset, hovered, panHandlers } = useSlidingHighlight(state.index, state.routes.length, open, {
    upright,
    start: upright ? height - bottom - TAB_BAR_SIZE - RAIL_GAP - pillLength : gutter.marginLeft + spacing.xl,
  });

  return (
    <>
    {/* Rows fade out before they reach the bar. */}
    {upright ? null : <LinearGradient pointerEvents="none" colors={[`${colors.canvas}00`, colors.canvas]} locations={[0, 0.55]} style={[styles.fade, { height: space + 16 }]} />}
    <View pointerEvents="box-none" style={upright
        ? [styles.rail, { bottom, width: rail }, tucked && styles.tucked]
        : [styles.wrap, { bottom, left: gutter.marginLeft + spacing.xl, right: gutter.marginRight + spacing.xl }]}>
      <View style={[styles.pill, upright && styles.pillUpright, styles.shadow, { backgroundColor: colors.tabBar }]} accessibilityRole="tablist" {...panHandlers}>
        <Animated.View
          pointerEvents="none"
          style={[styles.tab, upright && styles.tabUpright, styles.highlight, { backgroundColor: colors.tabActive, transform: [upright ? { translateY: offset } : { translateX: offset }] }]}
        />
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const lit = (hovered ?? state.index) === index;
          const icon = ICONS[route.name] ?? 'home';
          const label = descriptors[route.key].options.tabBarLabel;
          return (
            <PressableScale
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={typeof label === 'string' ? label : route.name}
              accessibilityState={{ selected: focused }}
              onPress={() => open(index)}
              onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
              style={[styles.tab, upright && styles.tabUpright]}
            >
              <Icon name={icon} size={26} filled={lit} color={lit ? colors.primary : colors.textSecondary} />
            </PressableScale>
          );
        })}
      </View>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={t(ADD_LABEL[current] ?? 'expenses.addExpense')}
          onPress={() => {
            // Shopping and Calendar know their open list and selected day, so they add for themselves.
            if (ADD_LABEL[current]) navigation.emit({ type: 'tabAdd' as 'tabPress', target: state.routes[state.index].key, canPreventDefault: true });
            else navigation.getParent()?.navigate('CreateExpense', undefined, { pop: true });
          }}
          style={[styles.add, styles.shadow, { backgroundColor: colors.primary }]}
        >
          <Icon name="plus" size={28} color={colors.onPrimary} />
        </PressableScale>
    </View>
    </>
  );
};

const styles = StyleSheet.create({
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  wrap: {
    position: 'absolute',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tucked: { display: 'none' },
  // iOS sets the clock a little left of the strip's middle; the padding lines the bar up with it.
  rail: { position: 'absolute', right: 0, paddingRight: 12, alignItems: 'center', gap: RAIL_GAP },
  pill: { flexDirection: 'row', height: TAB_BAR_SIZE, padding: PILL_PADDING, borderRadius: TAB_BAR_SIZE / 2 },
  pillUpright: { flexDirection: 'column', height: undefined, width: TAB_BAR_SIZE },
  tab: { width: TAB_WIDTH, height: TAB_BAR_SIZE - 10, borderRadius: TAB_BAR_SIZE / 2, alignItems: 'center', justifyContent: 'center' },
  tabUpright: { width: TAB_BAR_SIZE - PILL_PADDING * 2, height: TAB_WIDTH },
  highlight: { position: 'absolute', left: PILL_PADDING, top: PILL_PADDING },
  add: { width: TAB_BAR_SIZE, height: TAB_BAR_SIZE, borderRadius: TAB_BAR_SIZE / 2, alignItems: 'center', justifyContent: 'center' },
  shadow: { shadowColor: '#0A1428', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.16, shadowRadius: 14, elevation: 8 },
});
