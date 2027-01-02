import React, { useEffect, useRef, useState } from 'react';
import { Alert, Image, Keyboard, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { newSettlementId, settlementsApi } from '../../api/settlementsApi';
import { getCurrencyOption } from '../../constants/currencies';
import { useLanguage } from '../../context/LanguageContext';
import { fontSizes, radii, spacing, useThemeColors } from '../../theme';
import { formatCurrency } from '../../utils/formatCurrency';
import { alertOpenSettingsForPhotoLibrary, ensureMediaLibraryPermission } from '../../utils/mediaLibraryPermission';
import { parseAmount, parseCents } from '../../utils/money';
import { prepareReceipt } from '../../utils/preparePhoto';
import { AppText } from '../AppText';
import { AmountField } from '../ui/AmountField';
import { BottomSheetModal } from '../ui/BottomSheetModal';
import { ChipRow } from '../ui/ChipRow';
import { FormFooter, FormHeader, FormInputRow, FormRow } from '../ui/Form';

/** paid: I paid them. received: they paid me. forgive: I let what they owe go. */
export type PaymentKind = 'paid' | 'received' | 'forgive';

type PaymentSheetProps = {
  kind: PaymentKind | null;
  householdId: string;
  myId: string;
  other: { id: string; firstName: string };
  /** What is open between the two right now. */
  owed: number;
  currency: string;
  onClose: () => void;
  /** Runs after every attempt that reached the server, so the page can show the real balance. */
  onSettled: () => void;
};

const METHODS = ['cash', 'transfer', 'app'] as const;
type Method = (typeof METHODS)[number];

export const PaymentSheet: React.FC<PaymentSheetProps> = ({ kind, householdId, myId, other, owed, currency, onClose, onSettled }) => {
  const colors = useThemeColors('paper');
  const { t } = useLanguage();
  // Keeps its content while the sheet slides away.
  const [shown, setShown] = useState<PaymentKind>('paid');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<Method | ''>('');
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Blocks a second tap immediately; the state only drives the spinner.
  const savingRef = useRef(false);
  // One id per opened sheet: retries after a lost response can't record the payment twice.
  const idRef = useRef('');

  useEffect(() => {
    if (!kind) return;
    setShown(kind);
    setAmount(owed.toFixed(2));
    setMethod('');
    setNote('');
    setPhoto(null);
    idRef.current = newSettlementId();
    // Only when the sheet opens: a balance refresh must not overwrite what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  const forgiving = shown === 'forgive';
  const value = parseAmount(amount);
  const title = forgiving
    ? t('settleUp.forgiveDebt')
    : t(shown === 'paid' ? 'settleUp.iPaidPerson' : 'settleUp.personPaidMe', { name: other.firstName });

  const close = () => {
    onClose();
  };

  const pickPhoto = async () => {
    Keyboard.dismiss();
    try {
      if (!(await ensureMediaLibraryPermission())) {
        alertOpenSettingsForPhotoLibrary(t, 'alerts.permissionDenied');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], allowsEditing: true, aspect: [4, 3], quality: 0.8, base64: false,
      });
      if (!result.canceled && result.assets[0]) setPhoto(await prepareReceipt(result.assets[0]));
    } catch (error) {
      if (__DEV__) console.error('Error picking image:', error);
      Alert.alert(t('common.error'), t('alerts.somethingWentWrong'));
    }
  };

  const save = async () => {
    if (savingRef.current) return;
    const amountCents = parseCents(amount);
    const owedCents = Math.round(owed * 100);
    if (amountCents <= 0) {
      Alert.alert(t('common.error'), t('alerts.invalidAmount'));
      return;
    }
    if (forgiving && amountCents > owedCents) {
      Alert.alert(t('common.error'), t('alerts.amountExceedsDebt'));
      return;
    }
    savingRef.current = true;
    setSaving(true);
    const iPaid = shown === 'paid';
    let attempted = false;
    try {
      if (!forgiving && amountCents > owedCents) {
        const confirmed = await new Promise<boolean>((resolve) => {
          Alert.alert(t('settleUp.overpaymentTitle'), t(iPaid ? 'settleUp.overpaymentPaid' : 'settleUp.overpaymentReceived', {
            name: other.firstName,
            amount: formatCurrency((amountCents - owedCents) / 100, currency),
          }), [
            { text: t('common.cancel'), style: 'cancel', onPress: () => resolve(false) },
            { text: t('settleUp.recordAnyway'), onPress: () => resolve(true) },
          ], { cancelable: true, onDismiss: () => resolve(false) });
        });
        if (!confirmed) return;
      }
      attempted = true;
      await settlementsApi.createSettlement({
        clientId: idRef.current,
        householdId,
        fromUserId: iPaid ? myId : other.id,
        toUserId: iPaid ? other.id : myId,
        amount: value,
        date: new Date().toISOString(),
        ...(forgiving
          ? {
              forgive: true,
              method: t('settleUp.forgiven'),
              note: value < owed
                ? `${t('settleUp.partialDebtForgiven')} (${formatCurrency(value, currency)} / ${formatCurrency(owed, currency)})`
                : t('settleUp.debtForgivenNote'),
            }
          : {
              method: method ? t(`settleUp.method_${method}`) : undefined,
              note: note.trim() || undefined,
              proofImageUrl: photo || undefined,
            }),
      });
      close();
    } catch (error: any) {
      Alert.alert(t('common.error'), error.response?.data?.error || t('alerts.somethingWentWrong'));
    } finally {
      savingRef.current = false;
      setSaving(false);
      // It may have gone through even though the response was lost, so always show the real balance.
      if (attempted) onSettled();
    }
  };

  const half = Math.floor(owed * 50) / 100;
  const portion = value === owed ? 'full' : value === half ? 'half' : '';

  return (
    <BottomSheetModal visible={kind !== null} style={[styles.sheet, { backgroundColor: colors.canvas }]} closeLabel={t('common.close')} onClose={close}>
      <FormHeader title={title} onCancel={close} />
      <ScrollView style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <AmountField
          value={amount}
          onChangeText={setAmount}
          currency={currency}
          symbol={getCurrencyOption(currency).symbol}
          label={t('expenses.amount')}
          hideCaption
          supportingText={t(shown === 'paid' ? 'home.youOweLine' : 'home.owesYouLine', { name: other.firstName, amount: formatCurrency(owed, currency) })}
        />
        {forgiving ? (
          <>
            {half >= 0.01 ? (
              <ChipRow
                options={[{ value: 'full', label: t('settleUp.fullAmount') }, { value: 'half', label: t('settleUp.halfAmount') }]}
                selected={portion}
                onSelect={(p) => { Keyboard.dismiss(); setAmount((p === 'half' ? half : owed).toFixed(2)); }}
                inset={spacing.xl}
                style={styles.centered}
              />
            ) : null}
            <AppText style={[styles.warning, { color: colors.textSecondary }]}>{t('alerts.forgiveWarning')}</AppText>
          </>
        ) : (
          <>
            <ChipRow
              options={METHODS.map((m) => ({ value: m as Method | '', label: t(`settleUp.method_${m}`) }))}
              selected={method}
              onSelect={(m) => { Keyboard.dismiss(); setMethod((current) => (current === m ? '' : m)); }}
              inset={spacing.xl}
              style={styles.centered}
            />
            <View style={styles.rows}>
              <FormInputRow label={t('settleUp.noteLabel')} value={note} onChangeText={setNote}
                placeholder={t('common.optional')} autoCapitalize="sentences" multiline maxLength={2000} />
              <FormRow label={t('settleUp.receiptPhoto')} value={photo ? t('settleUp.changePhoto') : t('common.optional')} onPress={pickPhoto} separator={!photo} />
              {photo ? (
                <View style={styles.photoBox}>
                  <Image source={{ uri: photo }} style={styles.photo} accessibilityLabel={t('settleUp.receiptPhoto')} />
                  <Pressable accessibilityRole="button" onPress={() => setPhoto(null)} hitSlop={8} style={styles.removePhoto}>
                    <AppText style={[styles.removeText, { color: colors.danger }]}>{t('settleUp.removePhoto')}</AppText>
                  </Pressable>
                </View>
              ) : null}
            </View>
          </>
        )}
      </ScrollView>
      <FormFooter title={forgiving ? t('settleUp.forgive') : t('settleUp.savePayment')} onPress={save} loading={saving} disabled={value <= 0} danger={forgiving} />
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  sheet: { maxHeight: '90%' },
  fill: { flexGrow: 0, flexShrink: 1 },
  content: { paddingBottom: spacing.xl },
  centered: { justifyContent: 'center' },
  rows: { marginTop: spacing.lg },
  warning: { fontSize: fontSizes.sm, lineHeight: 20, textAlign: 'center', paddingHorizontal: spacing.xl, marginTop: spacing.lg },
  photoBox: { paddingHorizontal: spacing.xl },
  photo: { width: '100%', height: 180, borderRadius: radii.lg },
  removePhoto: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  removeText: { fontSize: 15 },
});
