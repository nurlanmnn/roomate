import { AppText } from '../components/AppText';
import { PrimaryButton } from '../components/PrimaryButton';
import React, { useEffect, useRef, useState } from 'react';
import { createNavigationContainerRef, NavigationContainer, useNavigation } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Platform, View, ActivityIndicator } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useHousehold } from '../context/HouseholdContext';
import { useAnyPopupOpen } from '../hooks/useOpenPopups';
import { useInvitation } from '../context/InviteContext';
import { JoinHouseholdSheet } from '../components/Household/JoinHouseholdSheet';
import { Household } from '../api/householdsApi';
import { invalidateCache } from '../utils/queryCache';
import { useLanguage } from '../context/LanguageContext';
import { useThemeColors } from '../theme';

// Auth Screens
import { LandingScreen } from '../screens/Auth/LandingScreen';
import { LoginScreen } from '../screens/Auth/LoginScreen';
import { SignupScreen } from '../screens/Auth/SignupScreen';
import { VerifyEmailScreen } from '../screens/Auth/VerifyEmailScreen';
import { ForgotPasswordScreen } from '../screens/Auth/ForgotPasswordScreen';
import { ResetPasswordScreen } from '../screens/Auth/ResetPasswordScreen';

// Household Screen
import { HouseholdSelectScreen } from '../screens/Household/HouseholdSelectScreen';

// Main Screens
import { HomeScreen } from '../screens/Home/HomeScreen';
import { PageHeader } from './PageHeader';
import { FloatingTabBar } from './FloatingTabBar';
import { ExpensesScreen, ExpenseDetailsScreen } from '../screens/Expenses/ExpensesScreen';
import { CreateExpenseScreen } from '../screens/Expenses/CreateExpenseScreen';
import { PersonScreen } from '../screens/Expenses/PersonScreen';
import { SettleUpScreen } from '../screens/Expenses/SettleUpScreen';
import { SettlementHistoryScreen } from '../screens/Expenses/SettlementHistoryScreen';
import { ShoppingListScreen } from '../screens/Shopping/ShoppingListScreen';
import { CalendarScreen } from '../screens/Calendar/CalendarScreen';
import { CreateEventScreen } from '../screens/Calendar/CreateEventScreen';
import { ChoreRotationScreen } from '../screens/Calendar/ChoreRotationScreen';
import { CreateChoreScreen } from '../screens/Calendar/CreateChoreScreen';
import { SettingsScreen } from '../screens/Settings/SettingsScreen';
import { AccountSettingsScreen } from '../screens/Settings/AccountSettingsScreen';
import { HouseholdSettingsScreen } from '../screens/Settings/HouseholdSettingsScreen';
import { NotificationSettingsScreen } from '../screens/Settings/NotificationSettingsScreen';

const AuthStack = createNativeStackNavigator();
const MainStack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

const AuthNavigator = () => {
  return (
    <AuthStack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: 'transparent' },
      }}
      initialRouteName="Landing"
    >
      <AuthStack.Screen name="Landing" component={LandingScreen} />
      <AuthStack.Screen name="Login" component={LoginScreen} />
      <AuthStack.Screen name="Signup" component={SignupScreen} />
      <AuthStack.Screen name="VerifyEmail" component={VerifyEmailScreen} />
      <AuthStack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
      <AuthStack.Screen name="ResetPassword" component={ResetPasswordScreen} />
    </AuthStack.Navigator>
  );
};

/** Four top-level sections on a floating tab bar. Settings lives behind the Home avatar. */
const MainTabs = () => {
  const { t } = useLanguage();

  return (
    <Tab.Navigator tabBar={(props) => <FloatingTabBar {...props} />} screenOptions={{ headerShown: false, lazy: true }}>
      <Tab.Screen name="Home" component={HomeScreen} options={{ tabBarLabel: t('tabs.home') }} />
      <Tab.Screen name="Expenses" component={ExpensesScreen} options={{ tabBarLabel: t('tabs.money') }} />
      <Tab.Screen name="Shopping" component={ShoppingListScreen} options={{ tabBarLabel: t('tabs.shopping') }} />
      <Tab.Screen name="Calendar" component={CalendarScreen} options={{ tabBarLabel: t('tabs.calendar') }} />
    </Tab.Navigator>
  );
};

// Wrapper component for MainTabs that redirects if no household
const MainTabsWithGuard = () => {
  const { selectedHousehold } = useHousehold();
  const navigation = useNavigation<any>();

  useEffect(() => {
    // Redirect to HouseholdSelect if no household is selected or household is invalid
    if (!selectedHousehold || !selectedHousehold._id) {
      // Use requestAnimationFrame to ensure navigation happens after render
      const frameId = requestAnimationFrame(() => {
        navigation.reset({
          index: 0,
          routes: [{ name: 'HouseholdSelect' }],
        });
      });
      return () => cancelAnimationFrame(frameId);
    }
  }, [selectedHousehold, navigation]);

  // Don't render tabs if no household
  if (!selectedHousehold || !selectedHousehold._id) {
    return null;
  }

  return <MainTabs />;
};

const MainNavigator = () => {
  const { selectedHousehold } = useHousehold();
  const colors = useThemeColors();
  const { t } = useLanguage();

  return (
    <MainStack.Navigator
      initialRouteName={selectedHousehold ? 'Main' : 'HouseholdSelect'}
      screenOptions={{
        contentStyle: { backgroundColor: colors.background },
        header: (props) => <PageHeader {...props} />,
      }}
    >
      <MainStack.Screen
        name="HouseholdSelect"
        component={HouseholdSelectScreen}
        options={{ headerShown: false }}
      />
      <MainStack.Screen
        name="Main"
        component={MainTabsWithGuard}
        options={{ headerShown: false }}
      />
      <MainStack.Screen
        name="CreateExpense"
        component={CreateExpenseScreen}
        options={({ route }) => ({
          title: (route.params as { expense?: unknown } | undefined)?.expense
            ? t('expenses.editExpense')
            : t('expenses.addExpense'),
          // The screen draws its own title row.
          headerShown: false,
          presentation: 'modal',
          // Default native-stack dismiss is horizontal; vertical restores iOS sheet “pull down” feel.
          ...(Platform.OS === 'ios' ? { gestureDirection: 'vertical' as const } : {}),
        })}
      />
      <MainStack.Screen
        name="SettleUp"
        component={SettleUpScreen}
        options={{
          title: t('expenses.settleUp'),
        }}
      />
      <MainStack.Screen name="Person" component={PersonScreen} options={{ title: '' }} />
      <MainStack.Screen
        name="ExpenseDetails"
        component={ExpenseDetailsScreen}
        options={{ title: t('home.spendingInsights') }}
      />
      <MainStack.Screen
        name="SettlementHistory"
        component={SettlementHistoryScreen}
        options={{
          title: t('expenses.settlementHistory'),
        }}
      />
      <MainStack.Screen
        name="CreateEvent"
        component={CreateEventScreen}
        options={({ route }) => ({
          title: (route.params as { editingEvent?: unknown } | undefined)?.editingEvent
            ? t('events.editEvent')
            : t('events.addEvent'),
          // The screen draws its own title row.
          headerShown: false,
          presentation: 'modal',
          ...(Platform.OS === 'ios' ? { gestureDirection: 'vertical' as const } : {}),
        })}
      />
      <MainStack.Screen
        name="ChoreRotation"
        component={ChoreRotationScreen}
        options={{
          title: t('chores.title'),
        }}
      />
      <MainStack.Screen
        name="CreateChore"
        component={CreateChoreScreen}
        options={({ route }) => ({
          title: (route.params as { editingChore?: unknown } | undefined)?.editingChore
            ? t('chores.editChore')
            : t('chores.addChore'),
          // The screen draws its own title row.
          headerShown: false,
          presentation: 'modal',
          ...(Platform.OS === 'ios' ? { gestureDirection: 'vertical' as const } : {}),
        })}
      />
      <MainStack.Screen
        name="AccountSettings"
        component={AccountSettingsScreen}
        options={{
          title: t('accountSettingsScreen.title'),
        }}
      />
      <MainStack.Screen
        name="HouseholdSettings"
        component={HouseholdSettingsScreen}
        options={{
          title: t('householdSettingsScreen.title'),
        }}
      />
      <MainStack.Screen
        name="NotificationSettings"
        component={NotificationSettingsScreen}
        options={{
          title: t('notificationsScreen.title'),
        }}
      />
      <MainStack.Screen
        name="Settings"
        component={SettingsScreen}
        options={() => ({
          title: t('settings.title'),
        })}
      />
    </MainStack.Navigator>
  );
};

const navigationRef = createNavigationContainerRef<any>();

/** Pages that slide over the app hold unsaved typing, and a sheet can't be shown on top of them. */
const FORM_ROUTES = ['CreateExpense', 'CreateEvent', 'CreateChore'];
/** How long iOS takes to slide such a page away. A sheet shown before that is dropped and blocks every touch. */
const FORM_EXIT_MS = 800;

/** Above every page, so an invite link works wherever the app happens to be. */
const JoinInvitation: React.FC<{ routeName?: string }> = ({ routeName }) => {
  const { joining } = useInvitation();
  const { setSelectedHousehold } = useHousehold();
  const onJoined = (household: Household) => {
    invalidateCache('households:list');
    setSelectedHousehold(household);
    navigationRef.reset({ index: 0, routes: [{ name: 'Main' }] });
  };
  // An invite that arrives during a form or another popup waits until that is gone.
  const popupOpen = useAnyPopupOpen();
  const blocked = !routeName || FORM_ROUTES.includes(routeName) || popupOpen;
  const waited = useRef(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!joining) {
      waited.current = false;
      setOpen(false);
      return;
    }
    // Once open, the popup being counted is this sheet itself.
    if (open) return;
    if (blocked) {
      waited.current = true;
      return;
    }
    const timer = setTimeout(() => setOpen(true), waited.current ? FORM_EXIT_MS : 0);
    return () => clearTimeout(timer);
  }, [joining, blocked, open]);
  return <JoinHouseholdSheet visible={open && joining} onJoined={onJoined} />;
};

export const AppNavigator: React.FC = () => {
  const { user, isLoading, authRetryNeeded, retryAuth } = useAuth();
  const { t } = useLanguage();
  const colors = useThemeColors();

  const { isHydrating } = useHousehold();
  const [routeName, setRouteName] = useState<string>();
  const trackRoute = () => {
    const state = navigationRef.getRootState();
    setRouteName(state?.routes[state.index ?? 0]?.name);
  };
  if (isLoading || isHydrating) {
    return <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}><ActivityIndicator color={colors.primary} /></View>;
  }

  if (authRetryNeeded && !user) {
    return <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
      <AppText style={{ color: colors.text, textAlign: 'center' }}>{t('auth.restoreRetry')}</AppText>
      <PrimaryButton title={t('common.retry')} onPress={() => { void retryAuth(); }} />
    </View>;
  }
  return (
    <NavigationContainer ref={navigationRef} onReady={trackRoute} onStateChange={trackRoute}>
      {user ? <MainNavigator key={user._id} /> : <AuthNavigator />}
      {user ? <JoinInvitation routeName={routeName} /> : null}
    </NavigationContainer>
  );
};

