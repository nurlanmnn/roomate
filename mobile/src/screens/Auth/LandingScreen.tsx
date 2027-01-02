import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import * as Localization from 'expo-localization';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '../../components/AppText';
import { WelcomeReceipt } from '../../components/Home/WelcomeReceipt';
import { PrimaryButton } from '../../components/PrimaryButton';
import { RoomateMark } from '../../components/ui/RoomateMark';
import { useInvitation } from '../../context/InviteContext';
import { useLanguage } from '../../context/LanguageContext';
import { display, spacing, useThemeColors } from '../../theme';
import { usePageLayout } from '../../hooks/usePageLayout';

/** The first screen: a receipt like Home's, writing itself, instead of pages explaining it. */
export const LandingScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { t } = useLanguage();
  const { pendingCode } = useInvitation();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { column, gutter } = usePageLayout();
  const currency = Localization.getLocales()[0]?.currencyCode ?? 'USD';
  return (
    <View style={[styles.root, { backgroundColor: colors.canvas, paddingTop: insets.top }]}>
      <ScrollView
        style={styles.root}
        contentContainerStyle={[styles.page, column]}
        bounces={false}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brandBlock}>
          <RoomateMark size={64} />
          <AppText accessibilityRole="header" style={[styles.brand, { color: colors.text }]} maxFontSizeMultiplier={1.2}>Roomate</AppText>
          <AppText style={[styles.tagline, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.6}>{t('auth.appTagline')}</AppText>
        </View>
        <View accessible accessibilityRole="image" accessibilityLabel={t('auth.landingSample')}>
          <WelcomeReceipt currency={currency} />
        </View>
      </ScrollView>
      {/* Outside the scroll, so large text can never push the way in off the screen. */}
      <View style={[styles.actions, { paddingBottom: insets.bottom + spacing.lg }, gutter]}>
        {pendingCode ? (
          <AppText style={[styles.invited, { color: colors.text }]} maxFontSizeMultiplier={1.6}>{t('household.invitedSignIn')}</AppText>
        ) : null}
        <PrimaryButton title={t('auth.createAccount')} onPress={() => navigation.navigate('Signup', undefined, { pop: true })} />
        <PrimaryButton title={t('auth.login')} onPress={() => navigation.navigate('Login', undefined, { pop: true })} variant="outline" style={{ backgroundColor: colors.tint }} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  page: { flexGrow: 1 },
  brandBlock: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: spacing.xl, paddingTop: spacing.xxl, paddingBottom: spacing.xl },
  brand: { fontSize: 48, lineHeight: 56, ...display.heavy, letterSpacing: -1.6, marginTop: spacing.lg },
  tagline: { fontSize: 20, lineHeight: 27, marginTop: spacing.xs },
  invited: { fontSize: 17, lineHeight: 23, textAlign: 'center' },
  actions: { paddingHorizontal: spacing.xl, paddingTop: spacing.md, gap: spacing.md },
});
