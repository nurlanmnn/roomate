import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Eyes } from './Eyes';
import { useThemeColors } from '../../theme';
import { usePersonColor } from '../../hooks/usePersonColor';
import { hashId } from '../../utils/personHue';

type AvatarProps = {
  /** Whose it is: picks their colour. */
  userId?: string;
  /** The household they are shown in, when it isn't the selected one. */
  household?: { members: { _id: string }[] };
  name?: string;
  uri?: string;
  size?: number;
  /** Eyes closed: nothing is owed with them. */
  resting?: boolean;
};

export const getInitials = (name?: string) => {
  const text = name?.trim();
  if (!text) return '?';
  // Emoji are skipped: cutting one in half draws a broken character.
  const letters = text.split(/\s+/).flatMap((word) => word.match(/[\p{L}\p{N}]/u)?.[0] ?? []);
  if (letters.length === 0) return Array.from(text)[0];
  return (letters.length === 1 ? letters[0] : letters[0] + letters[letters.length - 1]).toUpperCase();
};

/** Everyone without a photo looks their own way. */
const GAZES = [[0.9, -0.4], [-0.9, -0.3], [0.7, 0.6], [-0.7, 0.6], [0.2, -1]] as const;

/** A person's photo, or their colour with a pair of eyes. Always shown beside the name. */
export const Avatar: React.FC<AvatarProps> = ({ userId, household, name, uri, size = 44, resting }) => {
  const colors = useThemeColors();
  const who = userId ?? name ?? '';
  const { fill, ink } = usePersonColor(household)(who);
  const [x, y] = GAZES[hashId(who) % GAZES.length];
  const dim = { width: size, height: size, borderRadius: size / 2 };

  const styles = React.useMemo(() => StyleSheet.create({
    image: {
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.border,
    },
    fallback: {
      alignItems: 'center',
      justifyContent: 'center',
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
    <View style={[styles.fallback, dim, { backgroundColor: fill }]}>
      <Eyes size={size * 0.15} x={x} y={y} closed={resting} ink={ink} />
    </View>
  );
};
