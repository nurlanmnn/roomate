import React, { useEffect, useState, useRef } from 'react';
import { AccessibilityInfo, Alert, AlertButton, Platform, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { SanctuaryScreenShell } from '../../components/sanctuary/SanctuaryScreenShell';
import { Icon } from '../../components/ui/Icon';
import { AppText } from '../../components/AppText';
import { BottomSheetModal } from '../../components/ui/BottomSheetModal';
import { Group, GroupRow } from '../../components/ui/Group';
import { Avatar } from '../../components/ui/Avatar';
import type { ThemePreference } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useHousehold } from '../../context/HouseholdContext';
import { useLanguage, LANGUAGES } from '../../context/LanguageContext';
import type { LanguageCode } from '../../context/LanguageContext';
import { useFocusEffect } from '@react-navigation/native';
import { fontWeights, spacing, useTheme, useThemeColors } from '../../theme';
import { getPrivacyPolicyUrl } from '../../api/apiClient';

/** Canonical hosted policy (works when dev API URL is unreachable from the device, e.g. Expo Go + localhost). */
const PRIVACY_POLICY_PRODUCTION_URL = 'https://roomate-api.vercel.app/legal/privacy';

const APPEARANCE_LABEL: Record<ThemePreference, string> = {
  system: 'settings.appearanceSystem',
  light: 'settings.appearanceLight',
  dark: 'settings.appearanceDark',
};

type SettingsScreenProps = {
  navigation: any;
  route?: any;
};

export const SettingsScreen: React.FC<SettingsScreenProps> = ({ navigation, route }) => {
  const { user, logout } = useAuth();
  const { selectedHousehold } = useHousehold();
  const colors = useThemeColors();
  const { theme, preference, setPreference } = useTheme();
  const { language, changeLanguage, t } = useLanguage();

  const [showLanguageModal, setShowLanguageModal] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const [reduceMotion, setReduceMotion] = useState(true);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => subscription.remove();
  }, []);

  useFocusEffect(
    React.useCallback(() => {
      scrollRef.current?.scrollTo({ y: 0, animated: !reduceMotion });
    }, [reduceMotion])
  );

  const fromHouseholdSelect = route?.params?.fromHouseholdSelect || false;
  const showHouseholdOptions = !!selectedHousehold && !fromHouseholdSelect;

  const currentLanguage = LANGUAGES.find((lang) => lang.code === language);

  const chooseAppearance = () => {
    const options: AlertButton[] = (['system', 'light', 'dark'] as const).map((value) => ({
      text: t(APPEARANCE_LABEL[value]),
      onPress: () => setPreference(value),
    }));
    // Android shows at most three buttons; there a tap outside cancels.
    if (Platform.OS === 'ios') options.push({ text: t('common.cancel'), style: 'cancel' });
    Alert.alert(t('settings.appearance'), undefined, options, { cancelable: true });
  };

  const handleLanguageSelect = async (code: LanguageCode) => {
    await changeLanguage(code);
    setShowLanguageModal(false);
  };

  const openPrivacyPolicy = async () => {
    const primary = getPrivacyPolicyUrl();
    const open = async (url: string) => {
      await WebBrowser.openBrowserAsync(url, {
        presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
      });
    };
    try {
      await open(primary);
    } catch {
      if (primary !== PRIVACY_POLICY_PRODUCTION_URL) {
        try {
          await open(PRIVACY_POLICY_PRODUCTION_URL);
          return;
        } catch {
          /* fall through */
        }
      }
      Alert.alert(t('common.error'), t('settings.privacyPolicyOpenError'));
    }
  };

  const handleLogout = () => {
    Alert.alert(t('settings.logOut'), t('settings.logOutConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('settings.logOut'),
        style: 'destructive',
        onPress: async () => {
          await logout();
        },
      },
    ]);
  };

  const styles = React.useMemo(
    () => StyleSheet.create({
      container: { flex: 1, backgroundColor: colors.canvas },
      scrollView: { flex: 1 },
      scrollContent: { paddingTop: spacing.md, paddingBottom: spacing.xl },
      profileGroup: { marginTop: spacing.xs },
      group: { marginTop: spacing.xl },
      languageValue: { fontSize: 15, color: colors.textSecondary, textAlign: 'right' },
      modalContent: {
        backgroundColor: colors.canvas,        paddingTop: spacing.sm,
        paddingBottom: spacing.xxl,
        maxHeight: '80%',
      },
      modalHeader: {
        flexDirection: 'row', alignItems: 'center',
        paddingHorizontal: spacing.xl, paddingBottom: spacing.sm, gap: spacing.sm,
      },
      modalTitle: { flex: 1, fontSize: 20, fontWeight: fontWeights.bold, color: colors.text },
      closeButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
      languageOption: {
        flexDirection: 'row', alignItems: 'center', minHeight: 60,
        paddingVertical: spacing.sm, paddingHorizontal: spacing.md, gap: spacing.sm,
      },
      languageInfo: { flex: 1, minWidth: 0 },
      languageName: { fontSize: 17, color: colors.text },
      languageNativeName: { fontSize: 14, color: colors.textSecondary, marginTop: spacing.xxs },
    }),
    [colors]
  );

  return (
    <SanctuaryScreenShell edges={['bottom']} innerStyle={styles.container}>
      <ScrollView
        ref={scrollRef}
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        contentInsetAdjustmentBehavior="never"
      >
        <Group style={styles.profileGroup}>
          <GroupRow
            title={user?.name || '—'}
            titleLines={0}
            subtitle={[user?.email, showHouseholdOptions ? selectedHousehold?.name : null].filter(Boolean).join('\n')}
            leading={<Avatar name={user?.name} uri={user?.avatarUrl} size={44} />}
            accessibilityHint={t('settings.tapToEditProfile')}
            onPress={() => navigation.navigate('AccountSettings')}
            chevron
          />
        </Group>

        <Group style={styles.group}>
          {showHouseholdOptions ? (
            <GroupRow
              icon="home"
              title={t('settings.householdSettings')}
              titleLines={0}
              onPress={() => navigation.navigate('HouseholdSettings')}
              chevron
            />
          ) : null}
          <GroupRow
            icon="bell"
            title={t('settings.notifications')}
            titleLines={0}
            onPress={() => navigation.navigate('NotificationSettings')}
            chevron
          />
          <GroupRow
            icon={theme === 'dark' ? 'moon' : 'sun'}
            title={t('settings.appearance')}
            titleLines={0}
            trailing={<AppText style={styles.languageValue}>{t(APPEARANCE_LABEL[preference])}</AppText>}
            onPress={chooseAppearance}
            chevron
          />
          <GroupRow
            icon="globe"
            title={t('settings.language')}
            titleLines={0}
            trailing={
              currentLanguage ? <AppText style={styles.languageValue}>{currentLanguage.nativeName}</AppText> : undefined
            }
            onPress={() => setShowLanguageModal(true)}
            chevron
          />
          <GroupRow
            icon="document"
            title={t('settings.privacyPolicy')}
            titleLines={0}
            onPress={openPrivacyPolicy}
            chevron
          />
        </Group>

        <Group style={styles.group}>
          <GroupRow
            title={t('settings.logOut')}
            titleLines={0}
            icon="exit"
            iconTone="danger"
            destructive
            onPress={handleLogout}
          />
        </Group>
      </ScrollView>

      <BottomSheetModal visible={showLanguageModal} onClose={() => setShowLanguageModal(false)}
        closeLabel={t('common.close')} style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <AppText accessibilityRole="header" style={styles.modalTitle}>{t('settings.language')}</AppText>
              <TouchableOpacity
                style={styles.closeButton}
                accessibilityRole="button"
                accessibilityLabel={t('common.close')}
                onPress={() => setShowLanguageModal(false)}
              >
                <Icon name="close" size={24} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Group>
                {LANGUAGES.map((lang) => (
                  <TouchableOpacity
                    key={lang.code}
                    accessibilityRole="radio"
                    accessibilityLabel={`${lang.name}, ${lang.nativeName}`}
                    accessibilityState={{ checked: language === lang.code, selected: language === lang.code }}
                    style={styles.languageOption}
                    onPress={() => handleLanguageSelect(lang.code)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.languageInfo}>
                      <AppText style={[styles.languageName, language === lang.code && { fontWeight: fontWeights.semibold }]}>{lang.name}</AppText>
                      <AppText style={styles.languageNativeName}>{lang.nativeName}</AppText>
                    </View>
                    {language === lang.code && (
                      <Icon name="check-circle" size={22} color={colors.primary} />
                    )}
                  </TouchableOpacity>
                ))}
              </Group>
            </ScrollView>
      </BottomSheetModal>
    </SanctuaryScreenShell>
  );
};
