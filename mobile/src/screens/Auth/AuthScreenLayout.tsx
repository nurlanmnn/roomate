import React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '../../components/AppText';
import { SanctuaryScreenShell } from '../../components/sanctuary/SanctuaryScreenShell';
import { HeaderIconButton } from '../../components/ui/ScreenHeader';
import { useLanguage } from '../../context/LanguageContext';
import { display, DISPLAY_MAX_FONT_SCALE, fontSizes, fontWeights, spacing, useThemeColors } from '../../theme';
import { usePageLayout } from '../../hooks/usePageLayout';

type AuthScreenLayoutProps = {
  title?: string;
  subtitle?: React.ReactNode;
  onBack?: () => void;
  children: React.ReactNode;
};

/** The auth flow shares one scrollable, keyboard-safe page. */
export const AuthScreenLayout: React.FC<AuthScreenLayoutProps> = ({
  title, subtitle, onBack, children,
}) => {
  const colors = useThemeColors();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { column } = usePageLayout();

  return (
    <SanctuaryScreenShell edges={[]}>
      <KeyboardAvoidingView style={[styles.fill, { paddingTop: insets.top }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}>
        <ScrollView style={styles.fill} contentContainerStyle={[styles.scrollContent, column]} keyboardShouldPersistTaps="handled">
          <View style={[
            styles.content,
            { paddingTop: spacing.xs, paddingBottom: insets.bottom + spacing.xl },
          ]}>
            <View style={styles.column}>
              {onBack ? (
                <View style={styles.backButton}>
                  <HeaderIconButton icon="chevron-left" onPress={onBack} accessibilityLabel={t('common.back')} />
                </View>
              ) : null}
              {title ? <AppText accessibilityRole="header" maxFontSizeMultiplier={DISPLAY_MAX_FONT_SCALE} style={[styles.title, !subtitle && styles.titleAlone, { color: colors.text }]}>{title}</AppText> : null}
              {subtitle ? <AppText maxFontSizeMultiplier={1.5} style={[styles.subtitle, { color: colors.textSecondary }]}>{subtitle}</AppText> : null}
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
  content: { flexGrow: 1, paddingHorizontal: spacing.xl },
  column: { width: '100%', maxWidth: 520, alignSelf: 'center' },
  backButton: { alignSelf: 'flex-start', marginBottom: spacing.xl },
  title: { fontSize: fontSizes.xxl, ...display.heavy, letterSpacing: -0.5, marginBottom: spacing.xs },
  titleAlone: { marginBottom: spacing.xl },
  subtitle: { fontSize: 17, lineHeight: 23, marginBottom: spacing.xl },
});
