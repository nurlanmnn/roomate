import React, { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, IconName } from '../components/ui/Icon';
import { PressableScale } from '../components/ui/PressableScale';
import { useLanguage } from '../context/LanguageContext';
import { project, rubberband, spacing, spring, springs, TAB_BAR_HEIGHT, TAB_BAR_SIZE, useReduceMotion, useThemeColors } from '../theme';

const ICONS: Record<string, IconName> = { Home: 'home', Expenses: 'money', Shopping: 'bag', Calendar: 'calendar' };

const ADD_LABEL: Record<string, string> = {
  Shopping: 'shopping.addItem',
  Calendar: 'calendar.addEvent',
};

const TAB_WIDTH = 58;
const PILL_PADDING = 5;
/** Where the middle of the first tab sits on screen. */
const FIRST_TAB_CENTER = spacing.xl + PILL_PADDING + TAB_WIDTH / 2;

const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max);

/**
 * The highlight behind the selected tab. It glides to a tapped tab, and sliding a finger along the
 * bar carries it; the tab under it opens on release.
 */
const useSlidingHighlight = (index: number, count: number, open: (index: number) => void) => {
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
  const follow = (pageX: number) => {
    const raw = pageX - FIRST_TAB_CENTER;
    const inside = clamp(raw, last);
    x.setValue(inside + rubberband(raw - inside, PILL_PADDING));
    setHovered(Math.round(inside / TAB_WIDTH));
  };

  const latest = useRef({ index, last, follow, settle, open, reduceMotion });
  latest.current = { index, last, follow, settle, open, reduceMotion };

  const pan = useRef(
    PanResponder.create({
      // Taps stay with the tabs; a sideways slide takes over.
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderGrant: (_, g) => {
        const from = live.current;
        const to = clamp(g.moveX - FIRST_TAB_CENTER, latest.current.last);
        x.stopAnimation();
        latest.current.follow(g.moveX);
        if (!latest.current.reduceMotion) {
          gap.setValue(from - to);
          Animated.spring(gap, spring(springs.press, { toValue: 0 })).start();
        }
      },
      onPanResponderMove: (_, g) => latest.current.follow(g.moveX),
      onPanResponderRelease: (_, g) => {
        const { last: end, settle: go, open: openTab } = latest.current;
        const velocity = g.vx * 1000;
        const next = Math.round(clamp(g.moveX - FIRST_TAB_CENTER + project(velocity, 0.98), end) / TAB_WIDTH);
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

  return { translateX: Animated.add(x, gap), hovered, panHandlers: pan.panHandlers };
};

/** Tabs that lie on the blue ground. */
const RECEIPT_TABS = ['Home', 'Expenses'];

/** Four tabs in a floating pill, with the add button beside it. Screens scroll underneath. */
export const FloatingTabBar: React.FC<BottomTabBarProps> = ({ state, descriptors, navigation }) => {
  const colors = useThemeColors();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const current = state.routes[state.index].name;

  const ground = RECEIPT_TABS.includes(current) ? colors.ground : colors.canvas;

  const open = (index: number) => {
    const route = state.routes[index];
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (state.index !== index && !event.defaultPrevented) navigation.navigate(route.name);
  };
  const { translateX, hovered, panHandlers } = useSlidingHighlight(state.index, state.routes.length, open);

  return (
    <>
    {/* Rows fade out before they reach the bar. */}
    <LinearGradient pointerEvents="none" colors={[`${ground}00`, ground]} locations={[0, 0.55]} style={styles.fade} />
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom - 6, spacing.md) }]}>
      <View style={[styles.pill, styles.shadow, { backgroundColor: colors.tabBar }]} accessibilityRole="tablist" {...panHandlers}>
        <Animated.View
          pointerEvents="none"
          style={[styles.tab, styles.highlight, { backgroundColor: colors.tabActive, transform: [{ translateX }] }]}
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
              style={styles.tab}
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
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: TAB_BAR_HEIGHT + 16 },
  wrap: {
    position: 'absolute',
    left: spacing.xl,
    right: spacing.xl,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  pill: { flexDirection: 'row', height: TAB_BAR_SIZE, padding: PILL_PADDING, borderRadius: TAB_BAR_SIZE / 2 },
  tab: { width: TAB_WIDTH, height: TAB_BAR_SIZE - 10, borderRadius: TAB_BAR_SIZE / 2, alignItems: 'center', justifyContent: 'center' },
  highlight: { position: 'absolute', left: PILL_PADDING, top: PILL_PADDING },
  add: { width: TAB_BAR_SIZE, height: TAB_BAR_SIZE, borderRadius: TAB_BAR_SIZE / 2, alignItems: 'center', justifyContent: 'center' },
  shadow: { shadowColor: '#0A1428', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.16, shadowRadius: 14, elevation: 8 },
});
