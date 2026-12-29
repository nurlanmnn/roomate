import React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '../../components/AppText';
import { SanctuaryScreenShell } from '../../components/sanctuary/SanctuaryScreenShell';
import { HeaderIconButton } from '../../components/ui/ScreenHeader';
import { RoomateMark } from '../../components/ui/RoomateMark';
import { useLanguage } from '../../context/LanguageContext';
import { fontSizes, fontWeights, spacing, useThemeColors } from '../../theme';

type AuthScreenLayoutProps = {
  title?: string;
  subtitle?: React.ReactNode;
  onBack?: () => void;
  landing?: boolean;
  children: React.ReactNode;
};

/** The auth flow shares one scrollable, keyboard-safe page. */
export const AuthScreenLayout: React.FC<AuthScreenLayoutProps> = ({
  title, subtitle, onBack, landing = false, children,
}) => {
  const colors = useThemeColors();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();

  return (
    <SanctuaryScreenShell edges={[]}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}>
        <ScrollView style={styles.fill} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          {landing ? (
            <>
              <View style={[styles.brandBlock, { paddingTop: insets.top + 72 }]}>
                <RoomateMark size={72} />
                <AppText accessibilityRole="header" style={[styles.brand, { color: colors.text }]} maxFontSizeMultiplier={1.2}>Roomate</AppText>
                <AppText style={[styles.description, { color: colors.textSecondary }]}>{t('auth.appTagline')}</AppText>
              </View>
              {/* The level from Home, lying flat. */}
              <View style={[styles.levelLine, { backgroundColor: colors.primary }]}>
                <View style={[styles.levelDot, { backgroundColor: colors.primary }]} />
              </View>
            </>
          ) : null}
          <View style={[
            styles.content,
            landing && { backgroundColor: colors.tint },
            { paddingTop: landing ? spacing.xxl : insets.top + spacing.xs, paddingBottom: insets.bottom + spacing.xl },
          ]}>
            <View style={styles.column}>
              {onBack ? (
                <View style={styles.backButton}>
                  <HeaderIconButton icon="chevron-back" onPress={onBack} accessibilityLabel={t('common.back')} />
                </View>
              ) : null}
              {title ? <AppText accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{title}</AppText> : null}
              {subtitle ? <AppText style={[styles.subtitle, { color: colors.textSecondary }]}>{subtitle}</AppText> : null}
              {children}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SanctuaryScreenShell>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  brandBlock: { paddingHorizontal: spacing.xl, paddingBottom: 72 },
  brand: { fontSize: 48, lineHeight: 56, fontWeight: fontWeights.bold, letterSpacing: -1.6, marginTop: spacing.lg },
  description: { fontSize: 17, lineHeight: 23, marginTop: spacing.xxs },
  levelLine: { height: 2.5, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  levelDot: { width: 10, height: 10, borderRadius: 5 },
  content: { flexGrow: 1, paddingHorizontal: spacing.xl },
  column: { width: '100%', maxWidth: 520, alignSelf: 'center' },
  backButton: { alignSelf: 'flex-start', marginBottom: spacing.xl },
  title: { fontSize: fontSizes.xxl, fontWeight: fontWeights.bold, letterSpacing: -0.5, marginBottom: spacing.xs },
  subtitle: { fontSize: 17, lineHeight: 23, marginBottom: spacing.xl },
});
