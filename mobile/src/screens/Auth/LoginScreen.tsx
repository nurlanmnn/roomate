import type { TextInputInstance } from 'react-native';
import { authErrorMessage } from '../../utils/authErrorMessage';
import React, { useRef, useState } from 'react';
import { View, StyleSheet, Alert, TouchableOpacity } from 'react-native';
import { FormTextInput } from '../../components/FormTextInput';
import { AuthScreenLayout } from './AuthScreenLayout';
import { PrimaryButton } from '../../components/PrimaryButton';
import { AppText } from '../../components/AppText';
import { authApi } from '../../api/authApi';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useThemeColors, spacing, fontSizes, fontWeights } from '../../theme';

export const LoginScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const passwordRef = useRef<TextInputInstance>(null);
  const { login } = useAuth();
  const { t } = useLanguage();
  const colors = useThemeColors();

  const handleLogin = async () => {
    if (loading) return;
    const emailTrim = email.trim();
    if (!emailTrim || !password) {
      Alert.alert(t('common.error'), t('alerts.fillRequiredFields'));
      return;
    }

    setLoading(true);
    try {
      if (!(await login(emailTrim, password))) {
        // The code from sign-up has usually expired, so a new one goes out. If that fails, the
        // next screen can send it again.
        await authApi.resendVerification(emailTrim).catch(() => {});
        navigation.navigate('VerifyEmail', { email: emailTrim }, { pop: true });
      }
    } catch (error: any) {
      Alert.alert(t('common.error'), authErrorMessage(error, t));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthScreenLayout title={t('auth.welcomeBack')} subtitle={t('auth.login')} onBack={() => navigation.navigate('Landing', undefined, { pop: true })}>
      <FormTextInput
        label={t('auth.email')}
        value={email}
        onChangeText={setEmail}
        placeholder={t('auth.emailPlaceholder')}
        keyboardType="email-address"
        textContentType="username"
        autoComplete="username"
        autoCorrect={false}
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />

      <FormTextInput
        ref={passwordRef}
        label={t('auth.password')}
        value={password}
        onChangeText={setPassword}
        placeholder={t('auth.passwordPlaceholder')}
        secureTextEntry
        textContentType="password"
        autoComplete="current-password"
        returnKeyType="go"
        onSubmitEditing={handleLogin}
      />

      <TouchableOpacity
        style={styles.forgotRow}
        onPress={() => navigation.navigate('ForgotPassword', undefined, { pop: true })}
        accessibilityRole="button"
      >
        <AppText style={[styles.forgotLink, { color: colors.primary }]}>{t('auth.forgotPassword')}</AppText>
      </TouchableOpacity>

      <PrimaryButton title={t('auth.login')} onPress={handleLogin} loading={loading} />

      <View style={styles.footer}>
        <AppText style={[styles.footerText, { color: colors.textSecondary }]}>{t('auth.noAccount')} </AppText>
        <TouchableOpacity accessibilityRole="button" style={styles.footerAction} onPress={() => navigation.navigate('Signup', undefined, { pop: true })}>
          <AppText style={[styles.linkText, { color: colors.primary }]}>{t('auth.signup')}</AppText>
        </TouchableOpacity>
      </View>
    </AuthScreenLayout>
  );
};

const styles = StyleSheet.create({
  forgotRow: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-end', marginBottom: spacing.md, maxWidth: '100%' },
  forgotLink: { fontSize: fontSizes.sm, fontWeight: fontWeights.semibold },
  footer: { alignItems: 'center', marginTop: spacing.xl, gap: spacing.xxs },
  footerText: { fontSize: fontSizes.sm, textAlign: 'center' },
  footerAction: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xs },
  linkText: { fontSize: fontSizes.sm, fontWeight: fontWeights.semibold, textAlign: 'center' },
});
