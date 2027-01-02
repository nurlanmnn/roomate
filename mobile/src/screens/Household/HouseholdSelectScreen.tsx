import React, { useState, useEffect } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SanctuaryScreenShell } from '../../components/sanctuary/SanctuaryScreenShell';
import { householdsApi, Household } from '../../api/householdsApi';
import { useAuth } from '../../context/AuthContext';
import { useHousehold } from '../../context/HouseholdContext';
import { useInvitation } from '../../context/InviteContext';
import { useLanguage } from '../../context/LanguageContext';
import { ListRow, RowIcon } from '../../components/ui/ListRow';
import { CreateHouseholdSheet } from '../../components/Household/CreateHouseholdSheet';
import { HouseholdCard } from '../../components/Household/HouseholdCard';
import { useThemeColors, spacing } from '../../theme';
import { AppText } from '../../components/AppText';
import { HeaderIconButton, ScreenHeader } from '../../components/ui/ScreenHeader';
import { PrimaryButton } from '../../components/PrimaryButton';
import { Avatar } from '../../components/ui/Avatar';
import { Paper, ReceiptLine } from '../../components/ui/Receipt';
import { LoadFailed } from '../../components/ui/LoadFailed';
import { authErrorMessage } from '../../utils/authErrorMessage';
import { getCached, dedupedFetch } from '../../utils/queryCache';
import { usePageLayout } from '../../hooks/usePageLayout';

export const HouseholdSelectScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { column, gutter } = usePageLayout();
  const { t } = useLanguage();
  const styles = React.useMemo(() => createStyles(colors, insets.bottom), [colors, insets.bottom]);
  const initialHouseholds = getCached<Household[]>('households:list');
  const [households, setHouseholds] = useState<Household[]>(() => initialHouseholds ?? []);
  const [loading, setLoading] = useState(!initialHouseholds);
  const [loadFailed, setLoadFailed] = useState(false);
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const { startJoining } = useInvitation();
  const { user } = useAuth();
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
      const err = error as { response?: { data?: { error?: string; code?: string } } };
      // The login has ended: the app is already back at the welcome screen.
      if (err.response?.data?.code === 'SESSION_INVALID') return;
      setLoadFailed(!cached);
      Alert.alert(t('common.error'), err.response?.data?.error || t('alerts.somethingWentWrong'));
    } finally {
      setLoading(false);
    }
  };

  const handleSelectHousehold = (household: Household) => {
    setSelectedHousehold(household);
    // Reset rather than replace: Home pushes this screen on top of the old Main,
    // and replacing would leave the previous household's tabs mounted underneath.
    navigation.reset({ index: 0, routes: [{ name: 'Main' }] });
  };

  /** Known to have none: the first thing a new account sees. */
  const firstTime = households.length === 0 && !loading && !loadFailed;

  return (
    <SanctuaryScreenShell edges={[]} innerStyle={styles.safeArea}>
      <ScreenHeader
        style={gutter}
        title={firstTime ? t('household.setupTitle') : households.length > 0 ? t('household.yourHouseholds') : ''}
        right={<HeaderIconButton icon="sliders"
          accessibilityLabel={t('settings.title')}
          onPress={() => navigation.navigate('Settings', undefined, { pop: true })} />}
      />
      {firstTime ? (
        <View style={styles.setup}>
          <ScrollView style={styles.scrollView} contentContainerStyle={[styles.setupContent, column]} bounces={false}>
            <AppText maxFontSizeMultiplier={1.6} style={styles.setupBody}>{t('household.setupBody')}</AppText>
            <View style={styles.setupReceipt} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Paper>
                <ReceiptLine leading={<Avatar name={user?.name} uri={user?.avatarUrl} size={36} />} label={user?.name ?? ''} value={0} />
                {/* Lines kept free for the people who are still to come. */}
                {[0, 1, 2].map((i) => <ReceiptLine key={i} leading={<View style={styles.freePlace} />} label="" text="" />)}
              </Paper>
            </View>
          </ScrollView>
          <View style={[styles.setupActions, gutter]}>
            <PrimaryButton title={t('household.createHousehold')} onPress={() => setCreateModalVisible(true)} />
            <PrimaryButton title={t('household.joinWithCode')} variant="outline" style={{ backgroundColor: colors.tint }} onPress={startJoining} />
          </View>
        </View>
      ) : (
      <View style={{ flex: 1 }}>
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[styles.scrollContent, column]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Household list */}
          {households.length > 0 ? (
            <Paper style={styles.section}>
              {households.map((household, i) => (
                <HouseholdCard
                  key={household._id}
                  household={household}
                  current={household._id === selectedHousehold?._id}
                  separator={i < households.length - 1}
                  onPress={() => handleSelectHousehold(household)}
                />
              ))}
            </Paper>
          ) : loading ? (
            <View style={styles.loadingBlock}>
              <ActivityIndicator size="large" color={colors.primary} />
            </View>
          ) : loadFailed ? (
            <LoadFailed onRetry={() => { setLoading(true); void loadHouseholds(); }} />
          ) : null}

          <View style={styles.actionsSection}>
            <ListRow leading={<RowIcon name="plus" />} title={t('household.createHousehold')} onPress={() => setCreateModalVisible(true)} />
            <ListRow leading={<RowIcon name="enter" />} title={t('household.joinWithCode')} separator={false} onPress={startJoining} />
          </View>
        </ScrollView>
      </View>
      )}

      <CreateHouseholdSheet visible={createModalVisible} onClose={() => setCreateModalVisible(false)} onCreated={handleSelectHousehold} />
    </SanctuaryScreenShell>
  );
};

const createStyles = (colors: ReturnType<typeof useThemeColors>, insetBottom: number) => StyleSheet.create({
  safeArea: { flex: 1 },
  scrollView: { flex: 1 },
  scrollContent: { flexGrow: 1, paddingTop: spacing.xl, paddingBottom: Math.max(spacing.xl, insetBottom + spacing.lg) },
  setup: { flex: 1 },
  setupContent: { flexGrow: 1 },
  setupBody: { fontSize: 17, lineHeight: 24, color: colors.textSecondary, paddingHorizontal: spacing.xl, paddingTop: spacing.xs },
  setupReceipt: { flexGrow: 1, justifyContent: 'center', paddingVertical: spacing.xl },
  freePlace: { width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.border },
  setupActions: { paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: insetBottom + spacing.lg, gap: spacing.md },
  section: { paddingHorizontal: 0, paddingTop: spacing.xs, paddingBottom: spacing.xxs },
  loadingBlock: { paddingVertical: spacing.xxxl, alignItems: 'center', justifyContent: 'center' },
  actionsSection: { marginTop: spacing.md },
});
