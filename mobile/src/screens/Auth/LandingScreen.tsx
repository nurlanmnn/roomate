import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import * as Localization from 'expo-localization';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '../../components/AppText';
import { Level } from '../../components/Home/Level';
import { PrimaryButton } from '../../components/PrimaryButton';
import { RoomateMark } from '../../components/ui/RoomateMark';
import { useInvitation } from '../../context/InviteContext';
import { useLanguage } from '../../context/LanguageContext';
import { fontWeights, spacing, useThemeColors } from '../../theme';
import type { LevelPerson } from '../../utils/levelLayout';

const SAMPLE: LevelPerson[] = [
  { id: 'leo', name: 'Leo', amount: 12, owedToMe: false },
  { id: 'sam', name: 'Sam', amount: 24.5, owedToMe: true },
  { id: 'mia', name: 'Mia', amount: 18, owedToMe: true },
];

/** The first screen: Home's own level with a sample household, instead of pages explaining it. */
export const LandingScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { t } = useLanguage();
  const { pendingCode } = useInvitation();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const currency = Localization.getLocales()[0]?.currencyCode ?? 'USD';
  return (
    <View style={[styles.root, { backgroundColor: colors.canvas, paddingTop: insets.top }]}>
      <ScrollView
        style={styles.root}
        contentContainerStyle={styles.page}
        bounces={false}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brandBlock}>
          <RoomateMark size={64} />
          <AppText accessibilityRole="header" style={[styles.brand, { color: colors.text }]} maxFontSizeMultiplier={1.2}>Roomate</AppText>
          <AppText style={[styles.tagline, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.6}>{t('auth.appTagline')}</AppText>
        </View>
        <View accessible accessibilityRole="image" accessibilityLabel={t('auth.landingSample')}>
          <Level people={SAMPLE} settledPeople={[]} currency={currency} />
        </View>
      </ScrollView>
      {/* Outside the scroll, so large text can never push the way in off the screen. */}
      <View style={[styles.actions, { backgroundColor: colors.tint, paddingBottom: insets.bottom + spacing.lg }]}>
        {pendingCode ? (
          <AppText style={[styles.invited, { color: colors.text }]} maxFontSizeMultiplier={1.6}>{t('household.invitedSignIn')}</AppText>
        ) : null}
        <PrimaryButton title={t('auth.createAccount')} onPress={() => navigation.navigate('Signup')} />
        <PrimaryButton title={t('auth.login')} onPress={() => navigation.navigate('Login')} variant="outline" style={{ backgroundColor: colors.canvas }} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  page: { flexGrow: 1 },
  brandBlock: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: spacing.xl, paddingTop: spacing.xxl, paddingBottom: spacing.xl },
  brand: { fontSize: 48, lineHeight: 56, fontWeight: fontWeights.bold, letterSpacing: -1.6, marginTop: spacing.lg },
  tagline: { fontSize: 20, lineHeight: 27, marginTop: spacing.xs },
  invited: { fontSize: 17, lineHeight: 23, textAlign: 'center' },
  actions: { paddingHorizontal: spacing.xl, paddingTop: spacing.md, gap: spacing.md },
});
