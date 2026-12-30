import React from 'react';
import { StyleSheet, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { Icon } from './Icon';
import { useThemeColors, fontSizes, inputReset, spacing } from '../../theme';

type SearchBarProps = Omit<TextInputProps, 'style' | 'value' | 'onChangeText'> & {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  style?: ViewStyle;
};

/** Soft tinted search field; its frame turns the accent colour while focused. */
export const SearchBar: React.FC<SearchBarProps> = ({
  value,
  onChangeText,
  placeholder = 'Search',
  style,
  onFocus,
  onBlur,
  ...rest
}) => {
  const colors = useThemeColors();
  const [focused, setFocused] = React.useState(false);

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: colors.tint, borderColor: focused ? colors.primary : colors.tint },
        style,
      ]}
    >
      <Icon name="search" size={18} color={colors.textTertiary} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        selectionColor={colors.primary}
        cursorColor={colors.primary}
        accessibilityLabel={placeholder}
        accessibilityRole="search"
        style={[styles.input, { color: colors.text }]}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        {...rest}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
    borderWidth: 1.5,
    borderRadius: 24,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
  },
  input: {
    ...inputReset,
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    fontSize: fontSizes.md,
    paddingVertical: 0,
  },
});
