import { Alert, Linking } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { getLegalPageUrl, LegalPage } from '../api/apiClient';
import { i18n } from '../locales';

const SUPPORT_EMAIL = 'support.roomateapp@gmail.com';
/** Used when the app's own server address can't be opened, such as a local one during development. */
const PUBLIC_PAGES = 'https://roomate-api.vercel.app/legal';

const openLegalPage = async (page: LegalPage): Promise<void> => {
  for (const url of new Set([getLegalPageUrl(page), `${PUBLIC_PAGES}/${page}`])) {
    try {
      await WebBrowser.openBrowserAsync(url, { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET });
      return;
    } catch {
      /* Try the next address. */
    }
  }
  Alert.alert(i18n.t('common.error'), i18n.t('settings.pageOpenError'));
};

export const openPrivacyPolicy = () => openLegalPage('privacy');
export const openTerms = () => openLegalPage('terms');

/** An email to us, or the support page on a phone without a mail app. */
export const contactSupport = async (): Promise<void> => {
  try {
    await Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=Roomate`);
  } catch {
    await openLegalPage('support');
  }
};
