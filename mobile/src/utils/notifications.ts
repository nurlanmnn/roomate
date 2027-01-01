import * as Notifications from 'expo-notifications';
import { deviceTimeZone } from './deviceTimeZone';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { apiClient } from '../api/apiClient';
import { authApi } from '../api/authApi';
import { i18n } from '../locales';
import { logger } from './logger';

/**
 * Notifications are intentionally OFF in Expo Go and ON in real builds
 * (TestFlight / App Store / bare workflow).
 *
 * Why: Expo Go shares a generic Expo push project, which means *every*
 * Expo Go user worldwide can theoretically receive someone else's pushes
 * if tokens leak. We also saw stray pings during local filter testing
 * (#mobile-perf debugging). Production builds use the app's own APNs
 * credentials so they're isolated and safe.
 *
 * `executionEnvironment === 'storeClient'` → Expo Go
 * `executionEnvironment === 'standalone'` → built app (TestFlight/App Store)
 * `executionEnvironment === 'bare'`        → bare React Native workflow
 */
const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
export const NOTIFICATIONS_ENABLED = !isExpoGo;

if (NOTIFICATIONS_ENABLED) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
} else {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: false,
      shouldShowList: false,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

const TOKEN_KEY = 'push_token_v1';

/** This phone's address for pushes. Never asks for permission; null when there is none. */
async function getPushToken(): Promise<string | null> {
  if ((await getPermissionStatus()) !== 'granted') return null;
  // Required outside Expo Go: the token is scoped to our Expo project.
  const projectId = Constants.expoConfig?.extra?.eas?.projectId;
  const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
  return data;
}

/**
 * Tell the server where to reach this phone, and in which language and time zone to write.
 * Safe to repeat. Does nothing until notifications have been allowed.
 */
export async function registerPushTokenWithBackend(): Promise<boolean> {
  try {
    const token = await getPushToken();
    if (!token) return false;
    await authApi.registerPushToken(token, i18n.locale, deviceTimeZone());
    await AsyncStorage.setItem(TOKEN_KEY, token);
    return true;
  } catch (error) {
    logger.error('Failed to register push token', error);
    return false;
  }
}

/** On sign-out: ends the login on the server and stops notifications to this phone. */
export async function endSessionOnBackend(): Promise<void> {
  try {
    const session = await apiClient.getTokenCached();
    const token = await AsyncStorage.getItem(TOKEN_KEY).catch(() => null);
    // Before the request, so a slow one can't erase what the next login stores.
    await AsyncStorage.removeItem(TOKEN_KEY).catch(() => {});
    // Signed out, or already in again: this must not end the new login.
    if (!session || session !== (await apiClient.getTokenCached())) return;
    await authApi.endSession(token ?? undefined);
  } catch (error) {
    logger.error('Failed to end the session on the server', error);
  }
}

/**
 * Returns the user's current iOS-level notification permission state. Used by
 * NotificationSettingsScreen to render the "Open iOS Settings" hint when
 * permission has been denied at the OS level.
 */
export async function getPermissionStatus(): Promise<
  'granted' | 'denied' | 'undetermined' | 'unavailable'
> {
  if (!NOTIFICATIONS_ENABLED) return 'unavailable';
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status === 'granted') return 'granted';
    if (status === 'denied') return 'denied';
    return 'undetermined';
  } catch {
    return 'unavailable';
  }
}

/**
 * Prompt for iOS notification permission. Safe to call repeatedly — once the
 * user has denied or accepted, iOS returns the same answer without showing
 * the dialog again. In that case the user must change it in Settings.
 */
export async function requestPermission(): Promise<
  'granted' | 'denied' | 'undetermined' | 'unavailable'
> {
  if (!NOTIFICATIONS_ENABLED) return 'unavailable';
  try {
    const { status } = await Notifications.requestPermissionsAsync();
    if (status === 'granted') return 'granted';
    if (status === 'denied') return 'denied';
    return 'undetermined';
  } catch {
    return 'unavailable';
  }
}
