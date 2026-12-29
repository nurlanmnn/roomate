import React, { useState, useEffect } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  Keyboard,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Localization from 'expo-localization';
import { SanctuaryScreenShell } from '../../components/sanctuary/SanctuaryScreenShell';
import { householdsApi, Household } from '../../api/householdsApi';
import { useHousehold } from '../../context/HouseholdContext';
import { useLanguage } from '../../context/LanguageContext';
import { AddressField } from '../../components/AddressField';
import type { AddressLocation } from '../../api/geoApi';
import { BottomSheetModal } from '../../components/ui/BottomSheetModal';
import { FormFooter, FormHeader, NameField } from '../../components/ui/Form';
import { ListRow, RowIcon } from '../../components/ui/ListRow';
import { HouseholdCard } from '../../components/Household/HouseholdCard';
import { CurrencyPicker } from '../../components/CurrencyPicker';
import { guessDefaultCurrencyFromLocale } from '../../constants/currencies';
import { useThemeColors, fontSizes, fontWeights, spacing } from '../../theme';
import { AppText } from '../../components/AppText';
import { HeaderIconButton, ScreenHeader } from '../../components/ui/ScreenHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadFailed } from '../../components/ui/LoadFailed';
import { getCached, dedupedFetch, invalidateCache } from '../../utils/queryCache';

export const HouseholdSelectScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const styles = React.useMemo(() => createStyles(colors, insets.bottom), [colors, insets.bottom]);
  const initialHouseholds = getCached<Household[]>('households:list');
  const [households, setHouseholds] = useState<Household[]>(() => initialHouseholds ?? []);
  const [loading, setLoading] = useState(!initialHouseholds);
  const [loadFailed, setLoadFailed] = useState(false);
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [joinModalVisible, setJoinModalVisible] = useState(false);
  const [householdName, setHouseholdName] = useState('');
  const [householdAddress, setHouseholdAddress] = useState('');
  const [householdAddressLocation, setHouseholdAddressLocation] = useState<AddressLocation | null>(null);
  const [householdCurrency, setHouseholdCurrency] = useState<string>(() =>
    guessDefaultCurrencyFromLocale(Localization.getLocales()[0]?.languageTag)
  );
  const [joinCode, setJoinCode] = useState('');
  const { selectedHousehold, setSelectedHousehold } = useHousehold();

  useEffect(() => {
    loadHouseholds();
  }, []);

  const loadHouseholds = async () => {
    // Paint any cached list synchronously so the login → select transition
    // has no empty state flash if the prefetch from AuthContext is already
    // in flight or done.
    const cached = getCached<Household[]>('households:list');
    if (cached) {
      setHouseholds(cached);
      setLoading(false);
    }
    setLoadFailed(false);
    try {
      const data = await dedupedFetch<Household[]>(
        'households:list',
        () => householdsApi.getHouseholds()
      );
      setHouseholds(data);
    } catch (error: unknown) {
      const err = error as { response?: { data?: { error?: string } } };
      setLoadFailed(!cached);
      Alert.alert(t('common.error'), err.response?.data?.error || t('alerts.somethingWentWrong'));
    } finally {
      setLoading(false);
    }
  };

  const handleCreateHousehold = async () => {
    if (!householdName.trim()) {
      Alert.alert(t('common.error'), t('household.householdName'));
      return;
    }

    try {
      const household = await householdsApi.createHousehold({
        name: householdName,
        address: householdAddress.trim() || undefined,
        addressLocation: householdAddress.trim() ? householdAddressLocation : null,
        currency: householdCurrency,
      });
      invalidateCache('households:list');
      setHouseholds([...households, household]);
      setCreateModalVisible(false);
      setHouseholdName('');
      setHouseholdAddress('');
      setHouseholdAddressLocation(null);
      Alert.alert(
        t('common.success'),
        `${t('household.householdCreated')}! ${t('householdSettingsScreen.inviteCode')}: ${household.joinCode}`,
        [{ text: t('common.ok'), onPress: () => handleSelectHousehold(household) }]
      );
    } catch (error: unknown) {
      const err = error as { response?: { data?: { error?: string } } };
      Alert.alert(t('common.error'), err.response?.data?.error || t('alerts.somethingWentWrong'));
    }
  };

  const handleJoinHousehold = async () => {
    if (!joinCode.trim()) {
      Alert.alert(t('common.error'), t('household.enterCode'));
      return;
    }

    try {
      const household = await householdsApi.joinHousehold({ joinCode: joinCode.trim().toUpperCase() });
      invalidateCache('households:list');
      setHouseholds([...households, household]);
      setJoinModalVisible(false);
      setJoinCode('');
      handleSelectHousehold(household);
    } catch (error: unknown) {
      const err = error as { response?: { data?: { error?: string } } };
      Alert.alert(t('common.error'), err.response?.data?.error || t('household.invalidCode'));
    }
  };

  const handleSelectHousehold = (household: Household) => {
    setSelectedHousehold(household);
    // Reset rather than replace: Home pushes this screen on top of the old Main,
    // and replacing would leave the previous household's tabs mounted underneath.
    navigation.reset({ index: 0, routes: [{ name: 'Main' }] });
  };

  return (
    <SanctuaryScreenShell edges={[]} innerStyle={styles.safeArea}>
      <ScreenHeader
        title={t('household.yourHouseholds')}
        right={<HeaderIconButton icon="sliders"
          accessibilityLabel={t('settings.title')}
          onPress={() => navigation.navigate('Settings', { fromHouseholdSelect: true })} />}
      />
      <View style={{ flex: 1 }}>
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Household list */}
          {households.length > 0 ? (
            <View style={styles.section}>
              {households.map((household, i) => (
                <HouseholdCard
                  key={household._id}
                  household={household}
                  current={household._id === selectedHousehold?._id}
                  separator={i < households.length - 1}
                  onPress={() => handleSelectHousehold(household)}
                />
              ))}
            </View>
          ) : loading ? (
            <View style={styles.loadingBlock}>
              <ActivityIndicator size="large" color={colors.primary} />
            </View>
          ) : loadFailed ? (
            <LoadFailed onRetry={() => { setLoading(true); void loadHouseholds(); }} />
          ) : (
            <EmptyState variant="minimal" icon="home"
              title={t('household.noHouseholds')}
              message={t('household.noHouseholdsDescription')} />
          )}

          <View style={styles.actionsSection}>
            <ListRow leading={<RowIcon name="plus" />} title={t('household.createHousehold')} onPress={() => setCreateModalVisible(true)} />
            <ListRow leading={<RowIcon name="enter" />} title={t('household.joinWithCode')} separator={false} onPress={() => setJoinModalVisible(true)} />
          </View>
        </ScrollView>
      </View>

      <BottomSheetModal visible={createModalVisible} closeLabel={t('common.close')} onClose={() => setCreateModalVisible(false)}>
        <FormHeader title={t('household.createHousehold')} onCancel={() => { Keyboard.dismiss(); setCreateModalVisible(false); }} />
        <ScrollView keyboardShouldPersistTaps="handled" style={styles.modalScroll}>
          <NameField label={t('householdSettingsScreen.householdName')} value={householdName} onChangeText={setHouseholdName}
            placeholder={t('household.householdName')} returnKeyType="done" autoFocus />
          <View style={styles.modalBody}>
            <AddressField
              label={t('household.householdLocation')}
              value={householdAddress}
              location={householdAddressLocation}
              onChange={(text, location) => {
                setHouseholdAddress(text);
                setHouseholdAddressLocation(location);
              }}
              placeholder={t('address.placeholder')}
            />
            <View style={styles.currencyField}>
              <AppText style={styles.currencyLabel}>{t('currency.label')}</AppText>
              <CurrencyPicker value={householdCurrency} onChange={setHouseholdCurrency} />
              <AppText style={styles.currencyHint}>{t('currency.createHint')}</AppText>
            </View>
          </View>
        </ScrollView>
        <FormFooter title={t('common.create')} onPress={handleCreateHousehold} disabled={!householdName.trim()} />
      </BottomSheetModal>

      <BottomSheetModal visible={joinModalVisible} closeLabel={t('common.close')} onClose={() => setJoinModalVisible(false)}>
        <FormHeader title={t('household.joinHousehold')} onCancel={() => { Keyboard.dismiss(); setJoinModalVisible(false); }} />
        <NameField label={t('householdSettingsScreen.inviteCode')} value={joinCode} onChangeText={(v) => setJoinCode(v.toUpperCase())}
          placeholder={t('household.enterCode')} autoCapitalize="characters" autoCorrect={false} autoFocus />
        <FormFooter title={t('household.joinHousehold')} onPress={handleJoinHousehold} disabled={!joinCode.trim()} />
      </BottomSheetModal>
    </SanctuaryScreenShell>
  );
};

const createStyles = (colors: ReturnType<typeof useThemeColors>, insetBottom: number) => StyleSheet.create({
  safeArea: { flex: 1 },
  scrollView: { flex: 1 },
  scrollContent: { flexGrow: 1, paddingTop: spacing.xl, paddingBottom: Math.max(spacing.xl, insetBottom + spacing.lg) },
  section: { marginBottom: spacing.lg },
  loadingBlock: { paddingVertical: spacing.xxxl, alignItems: 'center', justifyContent: 'center' },
  actionsSection: { marginTop: spacing.md },
  modalScroll: { flexGrow: 0, flexShrink: 1 },
  modalBody: { paddingHorizontal: spacing.xl },
  currencyField: { marginTop: spacing.md },
  currencyLabel: { fontSize: fontSizes.sm, fontWeight: fontWeights.semibold, color: colors.textSecondary, marginBottom: spacing.xs },
  currencyHint: { fontSize: fontSizes.sm, color: colors.textSecondary, marginTop: spacing.xs },
});
