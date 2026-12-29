import type { i18n } from '../locales';

export const authErrorMessage = (error: unknown, t: typeof i18n.t): string => {
  const response = (error as { response?: { status?: number; data?: { error?: string } } })?.response;
  if (!response) return t('auth.connectionProblem');
  if (response.status === 429) return t('auth.tooManyAttempts');
  if (response.status && response.status >= 500) return t('auth.serverProblem');
  if (response.status === 401) return t('auth.invalidCredentials');
  // The forms check everything else first, so a rejected shape is a mistyped email.
  if (response.status === 400 && response.data?.error === 'Invalid input') return t('accountSettingsScreen.invalidEmail');
  return response.data?.error || t('alerts.somethingWentWrong');
};
