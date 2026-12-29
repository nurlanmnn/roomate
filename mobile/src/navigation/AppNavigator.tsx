import { AppText } from '../components/AppText';
import { PrimaryButton } from '../components/PrimaryButton';
import React, { useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer, useNavigation } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Platform, View, ActivityIndicator } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useHousehold } from '../context/HouseholdContext';
import { useLanguage } from '../context/LanguageContext';
import { useThemeColors, fontSizes, fontWeights } from '../theme';

// Auth Screens
import { LandingScreen } from '../screens/Auth/LandingScreen';
import { IntroScreen, INTRO_SEEN_KEY } from '../screens/Auth/IntroScreen';
import { LoginScreen } from '../screens/Auth/LoginScreen';
import { SignupScreen } from '../screens/Auth/SignupScreen';
import { VerifyEmailScreen } from '../screens/Auth/VerifyEmailScreen';
import { ForgotPasswordScreen } from '../screens/Auth/ForgotPasswordScreen';
import { ResetPasswordScreen } from '../screens/Auth/ResetPasswordScreen';

// Household Screen
import { HouseholdSelectScreen } from '../screens/Household/HouseholdSelectScreen';

// Main Screens
import { HomeScreen } from '../screens/Home/HomeScreen';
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
  // First launch on this device shows the short intro before Landing.
  const [introSeen, setIntroSeen] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    AsyncStorage.getItem(INTRO_SEEN_KEY)
      .then((v) => setIntroSeen(v === '1'))
      .catch(() => setIntroSeen(true));
  }, []);
  if (introSeen === null) return null;

  return (
    <AuthStack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: 'transparent' },
      }}
      initialRouteName={introSeen ? 'Landing' : 'Intro'}
    >
      <AuthStack.Screen name="Intro" component={IntroScreen} />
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
        // Plain native header on the ground: ink title, accent controls.
        contentStyle: { backgroundColor: colors.background },
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.background },
        headerTitleStyle: {
          fontWeight: fontWeights.semibold,
          fontSize: fontSizes.md + 1,
          color: colors.text,
        },
        headerTintColor: colors.primary,
        headerBackTitleVisible: false,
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
          headerBackTitleVisible: false,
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
          headerBackTitleVisible: false,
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
          headerBackTitleVisible: false,
        }}
      />
      <MainStack.Screen
        name="HouseholdSettings"
        component={HouseholdSettingsScreen}
        options={{
          title: t('householdSettingsScreen.title'),
          headerBackTitleVisible: false,
        }}
      />
      <MainStack.Screen
        name="NotificationSettings"
        component={NotificationSettingsScreen}
        options={{
          title: t('notificationsScreen.title'),
          headerBackTitleVisible: false,
        }}
      />
      <MainStack.Screen
        name="Settings"
        component={SettingsScreen}
        options={() => ({
          title: t('settings.title'),
          headerBackTitleVisible: false,
          headerShown: true,
          gestureEnabled: true,
          headerBackVisible: true,
        })}
      />
    </MainStack.Navigator>
  );
};

export const AppNavigator: React.FC = () => {
  const { user, isLoading, authRetryNeeded, retryAuth } = useAuth();
  const { t } = useLanguage();
  const colors = useThemeColors();

  const { isHydrating } = useHousehold();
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
    <NavigationContainer>
      {user ? <MainNavigator key={user._id} /> : <AuthNavigator />}
    </NavigationContainer>
  );
};

