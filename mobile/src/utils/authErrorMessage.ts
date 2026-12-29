import type { i18n } from '../locales';

/** What the server says, in words a person would use. */
const KNOWN: Record<string, string> = {
  'Invalid OTP': 'auth.wrongCode',
  'OTP has expired': 'auth.codeExpired',
  'Invalid or expired reset code': 'auth.wrongCode',
  'Reset code has expired': 'auth.codeExpired',
  'Too many invalid attempts. Request a new code.': 'auth.codeTries',
  'Too many invalid attempts. Request a new reset code.': 'auth.codeTries',
  'An account with this email already exists': 'auth.emailExists',
};

export const authErrorMessage = (error: unknown, t: typeof i18n.t): string => {
  const response = (error as { response?: { status?: number; data?: { error?: string } } })?.response;
  if (!response) return t('auth.connectionProblem');
  if (response.status === 429) return t('auth.tooManyAttempts');
  if (response.status && response.status >= 500) return t('auth.serverProblem');
  if (response.status === 401) return t('auth.invalidCredentials');
  // The forms check everything else first, so a rejected shape is a mistyped email.
  if (response.status === 400 && response.data?.error === 'Invalid input') return t('accountSettingsScreen.invalidEmail');
  const known = KNOWN[response.data?.error ?? ''];
  if (known) return t(known);
  return response.data?.error || t('alerts.somethingWentWrong');
};
