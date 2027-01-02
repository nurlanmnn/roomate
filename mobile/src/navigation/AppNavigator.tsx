import { AppText } from '../components/AppText';
import { PrimaryButton } from '../components/PrimaryButton';
import React, { useEffect, useRef, useState } from 'react';
import { createNavigationContainerRef, NavigationContainer, useNavigation } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import * as Notifications from 'expo-notifications';
import { AppState, Platform, View, ActivityIndicator } from 'react-native';
import { SafeAreaProvider, useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useHousehold } from '../context/HouseholdContext';
import { useAnyPopupOpen } from '../hooks/useOpenPopups';
import { useInvitation } from '../context/InviteContext';
import { JoinHouseholdSheet } from '../components/Household/JoinHouseholdSheet';
import { Household, householdsApi } from '../api/householdsApi';
import { invalidateCache } from '../utils/queryCache';
import { getPermissionStatus, registerPushTokenWithBackend, requestPermission } from '../utils/notifications';
import { notificationTarget } from '../utils/notificationTarget';
import { useLanguage } from '../context/LanguageContext';
import { PaperContext, useTheme, useThemeColors } from '../theme';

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
import { ClearOfWindowButtons } from '../components/ClearOfWindowButtons';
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

/**
 * A form rises over the page as a sheet, so like every sheet it is drawn in the paper's colours. It measures
 * its own space: on a wide screen the sheet is narrower than the page.
 */
const onPaper = (Screen: React.ComponentType<any>) => {
  const Sheet: React.FC = (props) => {
    const frame = useSafeAreaFrame();
    const insets = useSafeAreaInsets();
    return (
      <SafeAreaProvider initialMetrics={{ frame, insets }}>
        <ClearOfWindowButtons sheet>
          <PaperContext.Provider value><Screen {...props} /></PaperContext.Provider>
        </ClearOfWindowButtons>
      </SafeAreaProvider>
    );
  };
  return Sheet;
};
const CreateExpenseSheet = onPaper(CreateExpenseScreen);
const CreateEventSheet = onPaper(CreateEventScreen);
const CreateChoreSheet = onPaper(CreateChoreScreen);

/** Left alone, pages colour the clock to suit the phone's appearance, not the one chosen in the app. */
const useClockStyle = () => (useTheme().theme === 'dark' ? 'light' : 'dark');

const AuthStack = createNativeStackNavigator();
const MainStack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

const AuthNavigator = () => {
  const statusBarStyle = useClockStyle();
  return (
    <AuthStack.Navigator
      screenOptions={{
        headerShown: false,
        statusBarStyle,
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
  const paper = useThemeColors('paper');
  const statusBarStyle = useClockStyle();
  const { t } = useLanguage();

  return (
    <MainStack.Navigator
      initialRouteName={selectedHousehold ? 'Main' : 'HouseholdSelect'}
      screenOptions={{
        statusBarStyle,
        contentStyle: { backgroundColor: colors.background },
        // Keep pushed screens as cards; CreateExpense explicitly opts into a modal below.
        presentation: 'card',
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
        component={CreateExpenseSheet}
        options={({ route }) => ({
          title: (route.params as { expense?: unknown } | undefined)?.expense
            ? t('expenses.editExpense')
            : t('expenses.addExpense'),
          // The screen draws its own title row.
          headerShown: false,
          presentation: 'modal',
          contentStyle: { backgroundColor: paper.background },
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
        component={CreateEventSheet}
        options={({ route }) => ({
          title: (route.params as { editingEvent?: unknown } | undefined)?.editingEvent
            ? t('events.editEvent')
            : t('events.addEvent'),
          // The screen draws its own title row.
          headerShown: false,
          presentation: 'modal',
          contentStyle: { backgroundColor: paper.background },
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
        component={CreateChoreSheet}
        options={({ route }) => ({
          title: (route.params as { editingChore?: unknown } | undefined)?.editingChore
            ? t('chores.editChore')
            : t('chores.addChore'),
          // The screen draws its own title row.
          headerShown: false,
          presentation: 'modal',
          contentStyle: { backgroundColor: paper.background },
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

/** True once nothing is in the way of `wanted`, and from then on until it is no longer wanted. */
const useClearStage = (wanted: boolean, routeName?: string): boolean => {
  const popupOpen = useAnyPopupOpen();
  const blocked = !routeName || FORM_ROUTES.includes(routeName) || popupOpen;
  const waited = useRef(false);
  const [clear, setClear] = useState(false);
  useEffect(() => {
    if (!wanted) {
      waited.current = false;
      setClear(false);
      return;
    }
    // Once clear, a popup being counted may be the wanted one itself.
    if (clear) return;
    if (blocked) {
      waited.current = true;
      return;
    }
    const timer = setTimeout(() => setClear(true), waited.current ? FORM_EXIT_MS : 0);
    return () => clearTimeout(timer);
  }, [wanted, blocked, clear]);
  return clear;
};

/** Above every page, so an invite link works wherever the app happens to be. */
const JoinInvitation: React.FC<{ routeName?: string }> = ({ routeName }) => {
  const { joining } = useInvitation();
  const { setSelectedHousehold } = useHousehold();
  const onJoined = (household: Household) => {
    invalidateCache('households:list');
    setSelectedHousehold(household);
    navigationRef.reset({ index: 0, routes: [{ name: 'Main' }] });
  };
  const open = useClearStage(joining, routeName);
  return <JoinHouseholdSheet visible={open && joining} onJoined={onJoined} />;
};

/** Long enough to see your household before iOS asks about notifications. */
const ASK_DELAY_MS = 2500;

/** Registers this phone, asks permission once there is a household, and opens what a tapped notification is about. */
const PushNotifications: React.FC<{ routeName?: string }> = ({ routeName }) => {
  const { language } = useLanguage();
  const { selectedHousehold, setSelectedHousehold } = useHousehold();
  const { joining } = useInvitation();
  const popupOpen = useAnyPopupOpen();
  const [allowed, setAllowed] = useState(false);

  // Coming back from iOS Settings can change the answer, and travelling changes the time zone.
  useEffect(() => {
    const check = () => { void getPermissionStatus().then((status) => {
      setAllowed(status === 'granted');
      if (status === 'granted') void registerPushTokenWithBackend();
    }); };
    check();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') check(); });
    return () => sub.remove();
  }, [language]);

  const quiet = routeName === 'Main' && !!selectedHousehold && !joining && !popupOpen;
  useEffect(() => {
    if (!quiet || allowed) return;
    const timer = setTimeout(async () => {
      if ((await getPermissionStatus()) !== 'undetermined') return;
      if ((await requestPermission()) === 'granted') setAllowed(await registerPushTokenWithBackend());
    }, ASK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [quiet, allowed]);

  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);
  const tapped = response && response.notification.request.identifier !== handled.current ? response : null;
  const ready = useClearStage(!!tapped, routeName);
  useEffect(() => {
    if (!tapped || !ready) return;
    handled.current = tapped.notification.request.identifier;
    // Otherwise the next launch would open it again.
    Notifications.clearLastNotificationResponse();
    const target = notificationTarget(tapped.notification.request.content.data);
    void (async () => {
      // What it is about is newer than anything saved on the phone.
      invalidateCache('');
      const id = target.householdId ?? selectedHousehold?._id;
      let household: Household | null = null;
      try {
        if (id) household = await householdsApi.getHousehold(id);
      } catch (error: any) {
        // Offline: open the app as it is. Gone or left: pick another household.
        if (![403, 404].includes(error?.response?.status)) return;
      }
      if (!navigationRef.isReady()) return;
      setSelectedHousehold(household);
      if (!household) {
        navigationRef.reset({ index: 0, routes: [{ name: 'HouseholdSelect' }] });
        return;
      }
      const main = { name: 'Main', state: { routes: [{ name: target.tab }] } };
      const routes = target.page ? [main, target.page] : [main];
      navigationRef.reset({ index: routes.length - 1, routes });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tapped, ready]);

  return null;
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
      {user ? <PushNotifications routeName={routeName} /> : null}
    </NavigationContainer>
  );
};

