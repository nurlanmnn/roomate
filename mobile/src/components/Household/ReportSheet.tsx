import React, { useEffect, useRef, useState } from 'react';
import { Alert, Keyboard, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { householdsApi, REPORT_REASONS, ReportReason } from '../../api/householdsApi';
import { useLanguage } from '../../context/LanguageContext';
import { spacing, useThemeColors } from '../../theme';
import { authErrorMessage } from '../../utils/authErrorMessage';
import { AppText } from '../AppText';
import { BottomSheetModal } from '../ui/BottomSheetModal';
import { FormFooter, FormHeader, FormInputRow } from '../ui/Form';
import { Icon } from '../ui/Icon';

type ReportSheetProps = {
  visible: boolean;
  householdId: string;
  person: { id: string; firstName: string };
  onClose: () => void;
};

/** Tells us about someone's photo, name, notes or behaviour. The person is not told. */
export const ReportSheet: React.FC<ReportSheetProps> = ({ visible, householdId, person, onClose }) => {
  const colors = useThemeColors('paper');
  const { t } = useLanguage();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  // Blocks a second tap immediately; the state only drives the spinner.
  const sendingRef = useRef(false);

  useEffect(() => {
    if (!visible) return;
    setReason(null);
    setNote('');
  }, [visible]);

  const send = async () => {
    if (!reason || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    try {
      await householdsApi.reportMember(householdId, { userId: person.id, reason, note: note.trim() || undefined });
      onClose();
      Alert.alert(t('report.sentTitle'), t('report.sentBody'));
    } catch (error) {
      Alert.alert(t('common.error'), authErrorMessage(error, t));
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const close = () => { if (!sendingRef.current) onClose(); };

  return (
    <BottomSheetModal visible={visible} style={[styles.sheet, { backgroundColor: colors.canvas }]} closeLabel={t('common.close')} onClose={close}>
      <FormHeader title={t('report.title', { name: person.firstName })} onCancel={close} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <AppText style={[styles.body, { color: colors.textSecondary }]}>{t('report.body')}</AppText>
        <View accessibilityRole="radiogroup">
          {REPORT_REASONS.map((option) => {
            const chosen = option === reason;
            return (
              <Pressable
                key={option}
                accessibilityRole="radio"
                accessibilityState={{ checked: chosen }}
                onPress={() => { Keyboard.dismiss(); setReason(option); }}
                style={({ pressed }) => [styles.row, { borderBottomColor: colors.border }, pressed && styles.pressed]}
              >
                <AppText style={[styles.label, { color: colors.text }]}>{t(`report.reason_${option}`)}</AppText>
                <Icon name={chosen ? 'check-circle' : 'circle'} size={24} color={chosen ? colors.primary : colors.textTertiary} />
              </Pressable>
            );
          })}
        </View>
        <FormInputRow label={t('report.note')} value={note} onChangeText={setNote}
          placeholder={t('common.optional')} autoCapitalize="sentences" multiline maxLength={1000} separator={false} />
      </ScrollView>
      <FormFooter title={t('report.send')} onPress={send} loading={sending} disabled={!reason} />
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  sheet: { maxHeight: '90%' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { paddingBottom: spacing.md },
  body: { fontSize: 15, lineHeight: 21, paddingHorizontal: spacing.xl, paddingBottom: spacing.sm },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56,
    paddingVertical: spacing.sm, marginHorizontal: spacing.xl, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  label: { flex: 1, fontSize: 17, lineHeight: 22 },
  pressed: { opacity: 0.55 },
});
