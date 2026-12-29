import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PressableScale } from '../components/ui/PressableScale';
import { useLanguage } from '../context/LanguageContext';
import { spacing, TAB_BAR_HEIGHT, TAB_BAR_SIZE, useThemeColors } from '../theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const ICONS: Record<string, { on: IconName; off: IconName }> = {
  Home: { on: 'home', off: 'home-outline' },
  Expenses: { on: 'wallet', off: 'wallet-outline' },
  Shopping: { on: 'cart', off: 'cart-outline' },
  Calendar: { on: 'calendar', off: 'calendar-outline' },
};

const ADD_LABEL: Record<string, string> = {
  Shopping: 'shopping.addItem',
  Calendar: 'calendar.addEvent',
};

/** Four tabs in a floating pill, with the add button beside it. Screens scroll underneath. */
export const FloatingTabBar: React.FC<BottomTabBarProps> = ({ state, descriptors, navigation }) => {
  const colors = useThemeColors();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const current = state.routes[state.index].name;

  // Home's lower half is tinted; the other tabs sit on the plain ground.
  const ground = current === 'Home' ? colors.tint : colors.canvas;

  return (
    <>
    {/* Rows fade out before they reach the bar. */}
    <LinearGradient pointerEvents="none" colors={[`${ground}00`, ground]} locations={[0, 0.55]} style={styles.fade} />
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom - 6, spacing.md) }]}>
      <View style={[styles.pill, styles.shadow, { backgroundColor: colors.tabBar }]} accessibilityRole="tablist">
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const icon = ICONS[route.name] ?? ICONS.Home;
          const label = descriptors[route.key].options.tabBarLabel;
          return (
            <PressableScale
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={typeof label === 'string' ? label : route.name}
              accessibilityState={{ selected: focused }}
              onPress={() => {
                const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
              }}
              onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
              style={[styles.tab, focused && { backgroundColor: colors.tabActive }]}
            >
              <Ionicons name={focused ? icon.on : icon.off} size={23} color={focused ? colors.primary : colors.textSecondary} />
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
            else navigation.getParent()?.navigate('CreateExpense');
          }}
          style={[styles.add, styles.shadow, { backgroundColor: colors.primary }]}
        >
          <Ionicons name="add" size={30} color={colors.onPrimary} />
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
  pill: { flexDirection: 'row', height: TAB_BAR_SIZE, padding: 5, borderRadius: TAB_BAR_SIZE / 2 },
  tab: { width: 58, height: TAB_BAR_SIZE - 10, borderRadius: TAB_BAR_SIZE / 2, alignItems: 'center', justifyContent: 'center' },
  add: { width: TAB_BAR_SIZE, height: TAB_BAR_SIZE, borderRadius: TAB_BAR_SIZE / 2, alignItems: 'center', justifyContent: 'center' },
  shadow: { shadowColor: '#0A1428', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.16, shadowRadius: 14, elevation: 8 },
});
