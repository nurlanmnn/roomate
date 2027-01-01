import type { TextInputInstance } from 'react-native';
import { authErrorMessage } from '../../utils/authErrorMessage';
import React, { useRef, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { PrimaryButton } from '../../components/PrimaryButton';
import { AuthScreenLayout } from './AuthScreenLayout';
import { AppText } from '../../components/AppText';
import { useThemeColors, fontSizes, fontWeights, spacing } from '../../theme';
import { FormTextInput } from '../../components/FormTextInput';
import { OtpSixDigits } from '../../components/auth/OtpSixDigits';
import { authApi } from '../../api/authApi';
import { useLanguage } from '../../context/LanguageContext';

export const ResetPasswordScreen: React.FC<{ navigation: any; route: any }> = ({ navigation, route }) => {
  const { email } = route.params as { email: string };
  const { t } = useLanguage();
  const colors = useThemeColors();
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const confirmRef = useRef<TextInputInstance>(null);
  const handleReset = async () => {
    if (loading) return;
    const otpString = otp.join('');
    if (otpString.length !== 6) {
      Alert.alert(t('common.error'), t('alerts.somethingWentWrong'));
      return;
    }
    if (newPassword.length < 8 || !newPassword.trim()) {
      Alert.alert(t('common.error'), t('auth.weakPassword'));
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert(t('common.error'), t('auth.passwordMismatch'));
      return;
    }

    setLoading(true);
    try {
      await authApi.resetPassword({ email, otp: otpString, newPassword });
      Alert.alert(t('common.success'), t('auth.passwordResetSuccess'), [
        { text: t('common.ok'), onPress: () => navigation.navigate('Login', undefined, { pop: true }) },
      ]);
    } catch (error: any) {
      Alert.alert(t('common.error'), authErrorMessage(error, t));
      setOtp(['', '', '', '', '', '']);
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setResendLoading(true);
    try {
      await authApi.requestPasswordReset(email);
      Alert.alert(t('common.success'), t('auth.codeSent'));
      setOtp(['', '', '', '', '', '']);
    } catch (error: any) {
      Alert.alert(t('common.error'), authErrorMessage(error, t));
    } finally {
      setResendLoading(false);
    }
  };

  const otpComplete = otp.join('').length === 6;
  const canSubmit = otpComplete && newPassword.length >= 8 && confirmPassword.length >= 8;

  return (
    <AuthScreenLayout title={t('auth.resetPasswordTitle')} onBack={() => navigation.navigate('ForgotPassword', undefined, { pop: true })} subtitle={<>
      {t('auth.resetPasswordSubtitle')}{'\n'}
      <AppText style={[styles.email, { color: colors.text }]}>{email}</AppText>
    </>}>
      <FormTextInput label={t('auth.email')} value={email} editable={false} onChangeText={() => {}}
        textContentType="username" autoComplete="username" autoCapitalize="none" />
      <OtpSixDigits value={otp} onChange={setOtp} />

      <FormTextInput
        label={t('auth.newPassword')}
        value={newPassword}
        onChangeText={setNewPassword}
        placeholder={t('auth.newPasswordPlaceholder')}
        secureTextEntry
        textContentType="newPassword"
        autoComplete="new-password"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => confirmRef.current?.focus()}
      />

      <FormTextInput
        ref={confirmRef}
        label={t('auth.confirmPassword')}
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        placeholder={t('auth.confirmPasswordPlaceholder')}
        secureTextEntry
        textContentType="newPassword"
        autoComplete="new-password"
        returnKeyType="go"
        onSubmitEditing={handleReset}
      />

      <PrimaryButton
        title={t('auth.resetPassword')}
        onPress={handleReset}
        loading={loading}
        disabled={!canSubmit}
      />

      <View style={styles.resendContainer}>
        <AppText style={[styles.resendText, { color: colors.textSecondary }]}>{t('auth.didntReceiveCode')} </AppText>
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
