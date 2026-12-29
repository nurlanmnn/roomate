import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PressableScale } from '../components/ui/PressableScale';
import { useLanguage } from '../context/LanguageContext';
import { spacing, TAB_BAR_SIZE, useThemeColors } from '../theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const ICONS: Record<string, { on: IconName; off: IconName }> = {
  Home: { on: 'home', off: 'home-outline' },
  Expenses: { on: 'wallet', off: 'wallet-outline' },
  Shopping: { on: 'cart', off: 'cart-outline' },
  Calendar: { on: 'calendar', off: 'calendar-outline' },
};

/** Tabs whose add button is the floating one. Shopping and Calendar still carry their own. */
const ADDS_EXPENSE = ['Home', 'Expenses'];

/** Four tabs in a floating pill, with the add button beside it. Screens scroll underneath. */
export const FloatingTabBar: React.FC<BottomTabBarProps> = ({ state, descriptors, navigation }) => {
  const colors = useThemeColors();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const current = state.routes[state.index].name;

  return (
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
      {ADDS_EXPENSE.includes(current) ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={t('expenses.addExpense')}
          onPress={() => navigation.getParent()?.navigate('CreateExpense')}
          style={[styles.add, styles.shadow, { backgroundColor: colors.primary }]}
        >
          <Ionicons name="add" size={30} color={colors.onPrimary} />
        </PressableScale>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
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
