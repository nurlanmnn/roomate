import type { NativeStackHeaderProps } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '../components/AppText';
import { HeaderIconButton } from '../components/ui/ScreenHeader';
import { useLanguage } from '../context/LanguageContext';
import { fontSizes, fontWeights, spacing, useThemeColors } from '../theme';

/**
 * Header of a pushed page. The app draws its own back button instead of UIKit's: on iOS 27 the
 * system one was reported dead on a page without a title.
 */
export const PageHeader: React.FC<NativeStackHeaderProps> = ({ navigation, options, back }) => {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  return (
    <View style={[styles.header, { paddingTop: insets.top + spacing.xxs, backgroundColor: colors.background }]}>
      <View style={styles.side}>
        {back ? (
          <HeaderIconButton
            icon="chevron-left"
            accessibilityLabel={t('common.back')}
            // A second tap while the page is already leaving must not close the page beneath it.
            onPress={() => { if (navigation.isFocused() && navigation.canGoBack()) navigation.goBack(); }}
          />
        ) : null}
      </View>
      {options.title ? (
        <AppText accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.title, { color: colors.text }]}>
          {options.title}
        </AppText>
      ) : <View style={styles.fill} />}
      <View style={[styles.side, styles.right]}>
        {options.headerRight?.({ canGoBack: !!back, tintColor: colors.primary })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.xl, paddingBottom: spacing.xs },
  // Equal growing sides keep the title centred on the page, whatever the action on the right.
  side: { flexGrow: 1, flexBasis: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center' },
  right: { justifyContent: 'flex-end' },
  fill: { flexShrink: 1 },
  title: { flexShrink: 1, fontSize: fontSizes.md + 1, fontWeight: fontWeights.semibold, textAlign: 'center' },
});
