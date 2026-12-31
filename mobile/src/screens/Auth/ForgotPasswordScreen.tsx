import { authErrorMessage } from '../../utils/authErrorMessage';
import React, { useState } from 'react';
import { Alert } from 'react-native';
import { AuthScreenLayout } from './AuthScreenLayout';
import { FormTextInput } from '../../components/FormTextInput';
import { PrimaryButton } from '../../components/PrimaryButton';
import { authApi } from '../../api/authApi';
import { useLanguage } from '../../context/LanguageContext';

export const ForgotPasswordScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const { t } = useLanguage();

  const handleSubmit = async () => {
    if (loading) return;
    const trimmed = email.trim();
    if (!trimmed) {
      Alert.alert(t('common.error'), t('alerts.fillRequiredFields'));
      return;
    }

    setLoading(true);
    try {
      await authApi.requestPasswordReset(trimmed);
      navigation.navigate('ResetPassword', { email: trimmed.toLowerCase() }, { pop: true });
    } catch (error: any) {
      Alert.alert(t('common.error'), authErrorMessage(error, t));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthScreenLayout title={t('auth.forgotPasswordTitle')} subtitle={t('auth.forgotPasswordHint')} onBack={() => navigation.navigate('Login', undefined, { pop: true })}>
      <FormTextInput
        label={t('auth.email')}
        value={email}
        onChangeText={setEmail}
        placeholder={t('auth.emailPlaceholder')}
        keyboardType="email-address"
        textContentType="emailAddress"
        autoComplete="email"
        autoCorrect={false}
        returnKeyType="go"
        onSubmitEditing={handleSubmit}
      />

      <PrimaryButton title={t('auth.sendResetCode')} onPress={handleSubmit} loading={loading} />
    </AuthScreenLayout>
  );
};
