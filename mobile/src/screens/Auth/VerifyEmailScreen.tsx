import { authErrorMessage } from '../../utils/authErrorMessage';
import React, { useEffect, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { PrimaryButton } from '../../components/PrimaryButton';
import { AuthScreenLayout } from './AuthScreenLayout';
import { AppText } from '../../components/AppText';
import { useThemeColors, fontSizes, fontWeights, spacing } from '../../theme';
import { OtpSixDigits } from '../../components/auth/OtpSixDigits';
import { authApi } from '../../api/authApi';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

export const VerifyEmailScreen: React.FC<{ navigation: any; route: any }> = ({ navigation, route }) => {
  const { email } = route.params;
  const { finishSignup } = useAuth();
  const { t } = useLanguage();
  const colors = useThemeColors();
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [loading, setLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const handleVerify = async () => {
    const otpString = otp.join('');
    if (otpString.length !== 6) {
      Alert.alert(t('common.error'), t('alerts.somethingWentWrong'));
      return;
    }

    setLoading(true);
    try {
      await authApi.verifyEmail(email, otpString);
    } catch (error: any) {
      Alert.alert(t('common.error'), authErrorMessage(error, t));
      // Clear OTP on error
      setOtp(['', '', '', '', '', '']);
      setLoading(false);
      return;
    }
    // The code is used up now, so a failed sign-in goes to Log in rather than back to the code.
    const signedIn = await finishSignup(email).catch(() => false);
    if (!signedIn) {
      setLoading(false);
      navigation.navigate('Login', undefined, { pop: true });
    }
  };

  // The last digit is the confirmation; the button stays for anyone who looks for it.
  const complete = otp.join('').length === 6;
  useEffect(() => {
    if (complete && !loading) void handleVerify();
  }, [complete]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleResend = async () => {
    setResendLoading(true);
    try {
      await authApi.resendVerification(email);
      Alert.alert(t('common.success'), t('auth.codeSent'));
      setOtp(['', '', '', '', '', '']);
    } catch (error: any) {
      Alert.alert(t('common.error'), authErrorMessage(error, t));
    } finally {
      setResendLoading(false);
    }
  };

  return (
    <AuthScreenLayout title={t('auth.verifyEmail')} onBack={() => navigation.goBack()} subtitle={<>
      {t('auth.enterCode')}{'\n'}
      <AppText style={[styles.email, { color: colors.text }]}>{email}</AppText>
    </>}>
      <OtpSixDigits value={otp} onChange={setOtp} />

      <PrimaryButton
        title={t('auth.verifyEmail')}
        onPress={handleVerify}
        loading={loading}
        disabled={!complete}
      />

      <View style={styles.resendContainer}>
        <AppText style={[styles.resendText, { color: colors.textSecondary }]}>{t('auth.didntReceiveCode')}</AppText>
        <TouchableOpacity onPress={handleResend} disabled={resendLoading} accessibilityRole="button" accessibilityState={{ disabled: resendLoading, busy: resendLoading }} style={styles.resendAction}>
          <AppText style={[styles.resendLink, { color: colors.primary }, resendLoading && styles.resendLinkDisabled]}>
            {resendLoading ? t('common.loading') : t('auth.resendCode')}
          </AppText>
        </TouchableOpacity>
      </View>
    </AuthScreenLayout>
  );
};

const styles = StyleSheet.create({
  email: { fontWeight: fontWeights.semibold },
  resendContainer: { alignItems: 'center', marginTop: spacing.xl, gap: spacing.xxs },
  resendText: { fontSize: fontSizes.sm, textAlign: 'center' },
  resendAction: { minHeight: 44, minWidth: 44, paddingHorizontal: spacing.xs, justifyContent: 'center', alignItems: 'center' },
  resendLink: { fontSize: fontSizes.sm, fontWeight: fontWeights.semibold, textAlign: 'center' },
  resendLinkDisabled: { opacity: 0.5 },
});
