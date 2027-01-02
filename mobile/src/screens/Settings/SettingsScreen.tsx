import type { ScrollViewInstance } from 'react-native';
import React, { useEffect, useState, useRef } from 'react';
import { AccessibilityInfo, Alert, AlertButton, Platform, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SanctuaryScreenShell } from '../../components/sanctuary/SanctuaryScreenShell';
import { Icon } from '../../components/ui/Icon';
import { AppText } from '../../components/AppText';
import { BottomSheetModal } from '../../components/ui/BottomSheetModal';
import { Group, GroupRow } from '../../components/ui/Group';
import { Avatar } from '../../components/ui/Avatar';
import type { ThemePreference } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage, LANGUAGES } from '../../context/LanguageContext';
import type { LanguageCode } from '../../context/LanguageContext';
import { useFocusEffect } from '@react-navigation/native';
import { display, fontWeights, spacing, useTheme, useThemeColors } from '../../theme';
import { contactSupport, openPrivacyPolicy, openTerms } from '../../utils/legalPages';
import { usePageLayout } from '../../hooks/usePageLayout';

const APPEARANCE_LABEL: Record<ThemePreference, string> = {
  system: 'settings.appearanceSystem',
  light: 'settings.appearanceLight',
  dark: 'settings.appearanceDark',
};

type SettingsScreenProps = {
  navigation: any;
};

export const SettingsScreen: React.FC<SettingsScreenProps> = ({ navigation }) => {
  const { user, logout } = useAuth();
  const colors = useThemeColors();
  const { column } = usePageLayout();
  const { theme, preference, setPreference } = useTheme();
  const { language, changeLanguage, t } = useLanguage();

  const [showLanguageModal, setShowLanguageModal] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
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
      modalTitle: { flex: 1, fontSize: 20, ...display.bold, color: colors.text },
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
    <SanctuaryScreenShell edges={[]} innerStyle={styles.container}>
      <ScrollView
        ref={scrollRef}
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, column]}
        contentInsetAdjustmentBehavior="automatic"
      >
        <Group style={styles.profileGroup}>
          <GroupRow
            title={user?.name || '—'}
            titleLines={0}
            subtitle={user?.email}
            leading={<Avatar name={user?.name} uri={user?.avatarUrl} size={44} />}
            accessibilityHint={t('settings.tapToEditProfile')}
            onPress={() => navigation.navigate('AccountSettings', undefined, { pop: true })}
            chevron
          />
        </Group>

        <Group style={styles.group}>
          <GroupRow
            icon="bell"
            title={t('settings.notifications')}
            titleLines={0}
            onPress={() => navigation.navigate('NotificationSettings', undefined, { pop: true })}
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
        </Group>

        <Group style={styles.group}>
          <GroupRow
            icon="info"
            title={t('settings.contactUs')}
            titleLines={0}
            onPress={() => { void contactSupport(); }}
            chevron
          />
          <GroupRow
            icon="document"
            title={t('settings.termsOfUse')}
            titleLines={0}
            onPress={openTerms}
            chevron
          />
          <GroupRow
            icon="lock"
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
