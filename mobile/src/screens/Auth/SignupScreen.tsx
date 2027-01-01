import type { TextInputInstance } from 'react-native';
import { openPrivacyPolicy, openTerms } from '../../utils/legalPages';
import { authErrorMessage } from '../../utils/authErrorMessage';
import React, { useRef, useState } from 'react';
import { View, StyleSheet, Alert, TouchableOpacity } from 'react-native';
import { AuthScreenLayout } from './AuthScreenLayout';
import { FormTextInput } from '../../components/FormTextInput';
import { PrimaryButton } from '../../components/PrimaryButton';
import { AppText } from '../../components/AppText';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useThemeColors, spacing, fontSizes, fontWeights } from '../../theme';
import { TEXT_LIMITS } from '../../constants/limits';

export const SignupScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const emailRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);
  const confirmRef = useRef<TextInputInstance>(null);
  const { signup } = useAuth();
  const { t } = useLanguage();
  const colors = useThemeColors();

  const handleSignup = async () => {
    if (loading) return;
    const nameTrim = name.trim();
    const emailTrim = email.trim();

    if (!nameTrim || !emailTrim || !password || !confirmPassword) {
      Alert.alert(t('common.error'), t('alerts.fillRequiredFields'));
      return;
    }

    if (password.length < 8 || !password.trim()) {
      Alert.alert(t('common.error'), t('auth.weakPassword'));
      return;
    }

    if (password !== confirmPassword) {
      Alert.alert(t('common.error'), t('auth.passwordMismatch'));
      return;
    }

    setLoading(true);
    try {
      await signup(nameTrim, emailTrim, password);
      navigation.navigate('VerifyEmail', { email: emailTrim }, { pop: true });
    } catch (error: any) {
      Alert.alert(t('common.error'), authErrorMessage(error, t));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthScreenLayout title={t('auth.createAccount')} onBack={() => navigation.navigate('Landing', undefined, { pop: true })}>
      <FormTextInput
        label={t('auth.name')}
        value={name} maxLength={TEXT_LIMITS.personName}
        onChangeText={setName}
        placeholder={t('auth.namePlaceholder')}
        autoCapitalize="words"
        textContentType="name"
        autoComplete="name"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => emailRef.current?.focus()}
      />

      <FormTextInput
        ref={emailRef}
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
        onSubmitEditing={handleSignup}
      />

      <AppText style={[styles.footerText, styles.agree, { color: colors.textSecondary }]}>{t('auth.agreeToTerms')}</AppText>
      <PrimaryButton title={t('auth.createAccount')} onPress={handleSignup} loading={loading} />

      <View style={styles.footer}>
        <AppText style={[styles.footerText, { color: colors.textSecondary }]}>{t('auth.haveAccount')} </AppText>
        <TouchableOpacity accessibilityRole="button" style={styles.footerAction} onPress={() => navigation.navigate('Login', undefined, { pop: true })}>
          <AppText style={[styles.linkText, { color: colors.primary }]}>{t('auth.login')}</AppText>
        </TouchableOpacity>
        <View style={styles.legal}>
          <TouchableOpacity accessibilityRole="link" style={styles.footerAction} onPress={openTerms}>
            <AppText style={[styles.footerText, { color: colors.textSecondary }]}>{t('settings.termsOfUse')}</AppText>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="link" style={styles.footerAction} onPress={openPrivacyPolicy}>
            <AppText style={[styles.footerText, { color: colors.textSecondary }]}>{t('settings.privacyPolicy')}</AppText>
          </TouchableOpacity>
        </View>
      </View>
    </AuthScreenLayout>
  );
};

const styles = StyleSheet.create({
  footer: { alignItems: 'center', marginTop: spacing.xl, gap: spacing.xxs },
  footerText: { fontSize: fontSizes.sm, textAlign: 'center' },
  agree: { marginBottom: spacing.md },
  legal: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: spacing.lg },
  footerAction: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xs },
  linkText: { fontSize: fontSizes.sm, fontWeight: fontWeights.semibold, textAlign: 'center' },
});
