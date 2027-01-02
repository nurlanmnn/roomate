import type { ScrollViewInstance } from 'react-native';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Keyboard, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import * as Localization from 'expo-localization';
import type { AddressLocation } from '../../api/geoApi';
import { Household, householdsApi } from '../../api/householdsApi';
import { guessDefaultCurrencyFromLocale } from '../../constants/currencies';
import { useLanguage } from '../../context/LanguageContext';
import { fontSizes, fontWeights, spacing, useThemeColors } from '../../theme';
import { invalidateCache } from '../../utils/queryCache';
import { AddressField } from '../AddressField';
import { AppText } from '../AppText';
import { CurrencyPicker } from '../CurrencyPicker';
import { BottomSheetModal } from '../ui/BottomSheetModal';
import { FormFooter, FormHeader, NameField } from '../ui/Form';
import { TEXT_LIMITS } from '../../constants/limits';

type CreateHouseholdSheetProps = {
  visible: boolean;
  onClose: () => void;
  onCreated: (household: Household) => void;
};

/** Name, optional address and currency of a new household. */
export const CreateHouseholdSheet: React.FC<CreateHouseholdSheetProps> = ({ visible, onClose, onCreated }) => {
  const colors = useThemeColors('paper');
  const { t } = useLanguage();
  const { height } = useWindowDimensions();
  const shortScreen = height < 700;
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [location, setLocation] = useState<AddressLocation | null>(null);
  const [currency, setCurrency] = useState<string>(() =>
    guessDefaultCurrencyFromLocale(Localization.getLocales()[0]?.languageTag)
  );
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [addressFocused, setAddressFocused] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const addressYRef = useRef(0);

  // A closing sheet takes its fields with it, and they may never report losing focus.
  useEffect(() => {
    if (!visible) setAddressFocused(false);
  }, [visible]);

  // Suggestions need room: hold the sheet at one height while an address is typed, field at the top.
  const handleAddressFocus = (focused: boolean) => {
    setAddressFocused(focused);
    if (focused) setTimeout(() => scrollRef.current?.scrollTo({ y: addressYRef.current, animated: true }), 50);
  };

  const create = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const household = await householdsApi.createHousehold({
        name,
        address: address.trim() || undefined,
        addressLocation: address.trim() ? location : null,
        currency,
      });
      invalidateCache('households:list');
      onClose();
      setName('');
      setAddress('');
      setLocation(null);
      // Home opens on the invite code.
      onCreated(household);
    } catch (error: unknown) {
      const err = error as { response?: { data?: { error?: string; code?: string } } };
      Alert.alert(t('common.error'), err.response?.data?.code === 'EMAIL_UNVERIFIED'
        ? t('household.confirmEmailFirst')
        : err.response?.data?.error || t('alerts.somethingWentWrong'));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <BottomSheetModal visible={visible} style={addressFocused ? styles.tallSheet : undefined} closeLabel={t('common.close')} onClose={onClose}>
      <FormHeader title={t('household.createHousehold')} onCancel={() => { Keyboard.dismiss(); onClose(); }} />
      <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" style={[styles.scroll, addressFocused && styles.scrollFill]}>
        <NameField label={t('householdSettingsScreen.householdName')} value={name} maxLength={TEXT_LIMITS.householdName} onChangeText={setName}
          placeholder={t('household.householdName')} returnKeyType="done" autoFocus />
        <View style={styles.body} onLayout={(e) => { addressYRef.current = e.nativeEvent.layout.y; }}>
          <AddressField
            label={t('household.householdLocation')}
            value={address}
            location={location}
            onChange={(text, next) => {
              setAddress(text);
              setLocation(next);
            }}
            placeholder={t('address.placeholder')}
            onFocusChange={handleAddressFocus}
          />
          <View style={styles.currencyField}>
            <AppText style={[styles.currencyLabel, { color: colors.textSecondary }]}>{t('currency.label')}</AppText>
            <CurrencyPicker value={currency} onChange={setCurrency} />
            <AppText style={[styles.currencyHint, { color: colors.textSecondary }]}>{t('currency.createHint')}</AppText>
          </View>
        </View>
      </ScrollView>
      {/* On a short phone the keyboard leaves room for the suggestions or the button, not both. */}
      {addressFocused && shortScreen ? null : (
        <FormFooter title={t('common.create')} onPress={create} loading={saving} disabled={!name.trim()} />
      )}
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  tallSheet: { height: '100%' },
  scrollFill: { flexGrow: 1 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { paddingHorizontal: spacing.xl },
  currencyField: { marginTop: spacing.md },
  currencyLabel: { fontSize: fontSizes.sm, fontWeight: fontWeights.semibold, marginBottom: spacing.xs },
  currencyHint: { fontSize: fontSizes.sm, marginTop: spacing.xs },
});
