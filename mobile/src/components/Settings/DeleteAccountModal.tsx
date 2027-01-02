import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  ScrollView,
} from 'react-native';
import { BottomSheetModal } from '../ui/BottomSheetModal';
import { FormHeader, FormFooter } from '../ui/Form';
import { AppText } from '../AppText';
import { FormTextInput } from '../FormTextInput';
import { useLanguage } from '../../context/LanguageContext';
import { useThemeColors, spacing } from '../../theme';

const DELETE_PHRASE = 'DELETE';

interface DeleteAccountModalProps {
  visible: boolean;
  onClose: () => void;
  onConfirm: (password: string) => void;
  loading: boolean;
  title: string;
  body: string;
  passwordLabel: string;
  typePhraseLabel: string;
  typePhraseHint: string;
  cancelLabel: string;
  confirmLabel: string;
}

export const DeleteAccountModal: React.FC<DeleteAccountModalProps> = ({
  visible,
  onClose,
  onConfirm,
  loading,
  title,
  body,
  passwordLabel,
  typePhraseLabel,
  typePhraseHint,
  cancelLabel,
  confirmLabel,
}) => {
  const colors = useThemeColors('paper');
  const { t } = useLanguage();
  const [password, setPassword] = useState('');
  const [phrase, setPhrase] = useState('');
  const requestClose = () => {
    if (!loading) onClose();
  };

  useEffect(() => {
    if (!visible) {
      setPassword('');
      setPhrase('');
    }
  }, [visible]);

  const canSubmit =
    password.length > 0 && phrase.trim().toUpperCase() === DELETE_PHRASE && !loading;

  return (
    <BottomSheetModal visible={visible} onClose={requestClose} closeLabel={cancelLabel}
      style={[styles.sheet, { backgroundColor: colors.canvas }]}>
      <FormHeader title={title} onCancel={requestClose} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <AppText style={[styles.body, { color: colors.textSecondary }]}>{body}</AppText>

        <FormTextInput
          variant="inset"
          containerStyle={{ ...styles.field, borderBottomColor: colors.border }}
          label={passwordLabel}
          value={password}
          onChangeText={setPassword}
          placeholder={t('auth.passwordPlaceholder')}
          secureTextEntry
          textContentType="password"
          autoComplete="current-password"
          editable={!loading}
        />

        <FormTextInput
          variant="inset"
          label={typePhraseLabel}
          value={phrase}
          onChangeText={setPhrase}
          placeholder={DELETE_PHRASE}
          autoCapitalize="characters"
          autoCorrect={false}
          editable={!loading}
          containerStyle={{ ...styles.field, borderBottomColor: colors.border }}
        />
        <AppText style={[styles.hint, { color: colors.textSecondary }]}>{typePhraseHint}</AppText>

      </ScrollView>
      <FormFooter title={confirmLabel} onPress={() => onConfirm(password)} danger
        disabled={!canSubmit} loading={loading} />
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  sheet: { maxHeight: '90%' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { paddingHorizontal: spacing.xl, paddingTop: spacing.sm },
  body: { fontSize: 14, marginBottom: spacing.lg },
  hint: { fontSize: 14, marginBottom: spacing.lg },
  field: { paddingHorizontal: 0, borderBottomWidth: StyleSheet.hairlineWidth },
});
