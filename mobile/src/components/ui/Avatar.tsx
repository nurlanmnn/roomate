import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { AppText } from '../AppText';
import { useThemeColors, fontWeights } from '../../theme';

type AvatarProps = {
  name?: string;
  uri?: string;
  size?: number;
};

export const getInitials = (name?: string) => {
  const text = name?.trim();
  if (!text) return '?';
  // Emoji are skipped: cutting one in half draws a broken character.
  const letters = text.split(/\s+/).flatMap((word) => word.match(/[\p{L}\p{N}]/u)?.[0] ?? []);
  if (letters.length === 0) return Array.from(text)[0];
  return (letters.length === 1 ? letters[0] : letters[0] + letters[letters.length - 1]).toUpperCase();
};

export const Avatar: React.FC<AvatarProps> = ({ name, uri, size = 44 }) => {
  const colors = useThemeColors();
  const initials = size < 30 ? Array.from(getInitials(name))[0] : getInitials(name);
  const dim = { width: size, height: size, borderRadius: size / 2 };

  const styles = React.useMemo(() => StyleSheet.create({
    image: {
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.border,
    },
    fallback: {
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    initials: {
      color: colors.primary,
      fontWeight: fontWeights.bold,
    },
  }), [colors]);

  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={[styles.image, dim]}
        // expo-image disk-caches avatars natively so re-renders and list
        // scrolls never re-decode or re-download the same file.
        cachePolicy="memory-disk"
        contentFit="cover"
        transition={120}
      />
    );
  }

  return (
    <View style={[styles.fallback, dim]}>
      <AppText
        style={[styles.initials, { fontSize: Math.max(11, size * 0.38) }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        maxFontSizeMultiplier={1.2}
      >
        {initials}
      </AppText>
    </View>
  );
};




