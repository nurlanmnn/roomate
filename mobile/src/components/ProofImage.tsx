import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, View, type ImageStyle, type StyleProp } from 'react-native';
import { Image } from 'expo-image';
import { AppText } from './AppText';
import { useLanguage } from '../context/LanguageContext';
import { useThemeColors } from '../theme';

export const ProofImage: React.FC<{ uri: string; style: StyleProp<ImageStyle>; label: string }> = ({ uri, style, label }) => {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const { t } = useLanguage();
  const colors = useThemeColors();
  return <View style={style}>
    <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="contain" cachePolicy="memory-disk"
      transition={0} accessible accessibilityLabel={label}
      onLoad={() => setStatus('loaded')} onError={() => setStatus('error')} />
    {status !== 'loaded' ? <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: 24 }]}>
      {status === 'loading' ? <ActivityIndicator color={colors.primary} />
        : <AppText accessibilityRole="alert" style={{ color: colors.text, textAlign: 'center' }}>{t('auth.photoLoadError')}</AppText>}
    </View> : null}
  </View>;
};
