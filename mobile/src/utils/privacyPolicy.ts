import { Alert } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { getPrivacyPolicyUrl } from '../api/apiClient';
import { i18n } from '../locales';

/** Canonical hosted policy (works when dev API URL is unreachable from the device, e.g. Expo Go + localhost). */
const PRIVACY_POLICY_PRODUCTION_URL = 'https://roomate-api.vercel.app/legal/privacy';

export const openPrivacyPolicy = async (): Promise<void> => {
  const primary = getPrivacyPolicyUrl();
  const open = async (url: string) => {
    await WebBrowser.openBrowserAsync(url, {
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
    });
  };
  try {
    await open(primary);
  } catch {
    if (primary !== PRIVACY_POLICY_PRODUCTION_URL) {
      try {
        await open(PRIVACY_POLICY_PRODUCTION_URL);
        return;
      } catch {
        /* fall through */
      }
    }
    Alert.alert(i18n.t('common.error'), i18n.t('settings.privacyPolicyOpenError'));
  }
};
