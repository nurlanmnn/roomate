import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  View,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  Pressable,
  Keyboard,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './AppText';
import { BottomSheetModal } from './ui/BottomSheetModal';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FIELD_LABEL_WIDTH, Group } from './ui/Group';
import { SearchBar } from './ui/SearchBar';
import {
  SUPPORTED_CURRENCIES,
  getCurrencyOption,
  getLocalizedCurrencyName,
  CurrencyOption,
} from '../constants/currencies';
import { useLanguage, type LanguageCode } from '../context/LanguageContext';
import { useThemeColors, fontWeights, spacing } from '../theme';

interface CurrencyPickerProps {
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
  /** Shown inline under the picker when the currency is locked. */
  lockedHint?: string;
  /** `row` renders the trigger as a label and value row for use inside a `Group`. */
  variant?: 'field' | 'row';
  /** Row variant only: shows a spinner in place of the chevron. */
  loading?: boolean;
}

export const CurrencyPicker: React.FC<CurrencyPickerProps> = ({
  value,
  onChange,
  disabled,
  lockedHint,
  variant = 'field',
  loading,
}) => {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { t, language } = useLanguage();
  const [modalVisible, setModalVisible] = useState(false);
  const [search, setSearch] = useState('');
  const styles = useMemo(() => createStyles(colors), [colors]);

  const selected = getCurrencyOption(value);
  const selectedDisplayName = getLocalizedCurrencyName(selected.code, language);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return SUPPORTED_CURRENCIES;
    return SUPPORTED_CURRENCIES.filter((c) => {
      const localized = getLocalizedCurrencyName(c.code, language).toLowerCase();
      return (
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        localized.includes(q) ||
        c.symbol.toLowerCase().includes(q)
      );
    });
  }, [search, language]);

  const open = useCallback(() => {
    if (disabled) return;
    setSearch('');
    setModalVisible(true);
  }, [disabled]);

  const handleSelect = useCallback(
    (code: string) => {
      Keyboard.dismiss();
      setModalVisible(false);
      if (code !== value) {
        onChange(code);
      }
    },
    [onChange, value]
  );

  const closeModal = useCallback(() => {
    Keyboard.dismiss();
    setModalVisible(false);
  }, []);

  const renderRow = useCallback(
    ({ item }: { item: CurrencyOption }) => (
      <CurrencyRow
        item={item}
        isSelected={item.code === value}
        language={language}
        colorsPrimary={colors.primary}
        styles={styles}
        onSelect={handleSelect}
      />
    ),
    [colors.primary, handleSelect, language, styles, value]
  );

  return (
    <>
      {variant === 'row' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t('currency.label')}: ${selectedDisplayName}, ${selected.code}`}
          accessibilityState={{ disabled: Boolean(disabled), expanded: modalVisible, busy: Boolean(loading) }}
          disabled={disabled}
          onPress={open}
          style={({ pressed }) => [styles.fieldRow, pressed && styles.fieldRowPressed]}
        >
          <AppText style={styles.fieldLabel} numberOfLines={2}>{t('currency.label')}</AppText>
          <AppText style={styles.fieldValue}>
            {selectedDisplayName} · {selected.code}
          </AppText>
          {loading ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : disabled ? (
            <Ionicons name="lock-closed-outline" size={18} color={colors.textTertiary} />
          ) : (
            <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
          )}
        </Pressable>
      ) : (
        <>
      <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`${t('currency.label')}: ${selectedDisplayName}, ${selected.code}`}
            accessibilityState={{ disabled: Boolean(disabled), expanded: modalVisible }}
            disabled={disabled}
            style={[styles.pickerButton, disabled && styles.pickerDisabled]}
            onPress={open}
            activeOpacity={disabled ? 1 : 0.7}
          >
            <View style={styles.selectedRow}>
              <View style={styles.symbolBadge}>
                <AppText style={styles.symbolText}>{selected.symbol}</AppText>
              </View>
              <View style={styles.rowText}>
                <AppText style={styles.rowName}>{selectedDisplayName}</AppText>
                <AppText style={styles.rowCode}>{selected.code}</AppText>
              </View>
              {!disabled && (
                <Ionicons name="chevron-down-outline" size={20} color={colors.textSecondary} />
              )}
              {disabled && <Ionicons name="lock-closed-outline" size={18} color={colors.textTertiary} />}
            </View>
          </TouchableOpacity>

          {disabled && lockedHint ? <AppText style={styles.lockedHint}>{lockedHint}</AppText> : null}
        </>
      )}

      <BottomSheetModal visible={modalVisible} onClose={closeModal} closeLabel={t('common.close')}
        style={[styles.modalContent, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
          <Pressable accessible={false} accessibilityRole="button" accessibilityLabel={t('common.dismissKeyboard')} style={{ flex: 1 }} onPress={Keyboard.dismiss}>
            <View style={styles.modalHeader}>
              <AppText accessibilityRole="header" style={styles.modalTitle}>{t('currency.pickerTitle')}</AppText>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('common.close')} style={styles.closeButton} onPress={closeModal}>
                <Ionicons name="close-outline" size={26} color={colors.text} />
              </TouchableOpacity>
            </View>
            <View
              style={styles.searchWrap}
              onTouchEnd={(event) => {
                event.stopPropagation();
              }}
            >
              <SearchBar
                style={{ borderWidth: 0 }}
                value={search}
                onChangeText={setSearch}
                placeholder={t('currency.searchPlaceholder')}
                autoCapitalize="characters"
              />
            </View>
            <Group style={styles.listGroup}>
            <FlatList
              data={filtered}
              keyExtractor={(item) => item.code}
              renderItem={renderRow}
              extraData={value}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              initialNumToRender={15}
            />
            </Group>
          </Pressable>
      </BottomSheetModal>
    </>
  );
};

const CurrencyRow = React.memo(function CurrencyRow({
  item,
  isSelected,
  language,
  colorsPrimary,
  styles,
  onSelect,
}: {
  item: CurrencyOption;
  isSelected: boolean;
  language: LanguageCode;
  colorsPrimary: string;
  styles: ReturnType<typeof createStyles>;
  onSelect: (code: string) => void;
}) {
  const displayName = getLocalizedCurrencyName(item.code, language);
  return (
    <TouchableOpacity
      accessibilityRole="radio"
      accessibilityState={{ selected: isSelected, checked: isSelected }}
      style={styles.row}
      onPress={() => onSelect(item.code)}
      activeOpacity={0.7}
    >
      <View style={styles.symbolBadge}>
        <AppText style={styles.symbolText}>{item.symbol}</AppText>
      </View>
      <View style={styles.rowText}>
        <AppText style={[styles.rowName, isSelected && styles.rowNameSelected]}>{displayName}</AppText>
        <AppText style={styles.rowCode}>{item.code}</AppText>
      </View>
      {isSelected && <Ionicons name="checkmark-circle-outline" size={22} color={colorsPrimary} />}
    </TouchableOpacity>
  );
});

const createStyles = (colors: ReturnType<typeof useThemeColors>) =>
  StyleSheet.create({
    fieldRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 60,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    fieldRowPressed: {
      opacity: 0.6,
    },
    fieldLabel: {
      width: FIELD_LABEL_WIDTH,
      fontSize: 17,
      color: colors.text,
    },
    fieldValue: {
      flex: 1,
      minWidth: 0,
      fontSize: 15,
      color: colors.textSecondary,
      textAlign: 'right',
    },
    pickerButton: {
      paddingVertical: spacing.sm,
      minHeight: 60,
      justifyContent: 'center',
    },
    pickerDisabled: {
      opacity: 0.9,
    },
    selectedRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    symbolBadge: {
      minWidth: 36,
      minHeight: 36,
      alignItems: 'center',
      justifyContent: 'center',
    },
    symbolText: {
      fontSize: 17,
      fontWeight: fontWeights.bold,
      color: colors.textSecondary,
    },
    rowText: {
      flex: 1,
      minWidth: 0,
    },
    rowName: {
      fontSize: 17,
      color: colors.text,
    },
    rowCode: {
      fontSize: 14,
      color: colors.textSecondary,
      marginTop: 2,
      fontVariant: ['tabular-nums'],
    },
    lockedHint: {
      fontSize: 14,
      color: colors.textTertiary,
      marginTop: spacing.xs,
      lineHeight: 16,
    },
    modalContent: {
      backgroundColor: colors.canvas,      height: '82%',
      paddingTop: spacing.lg,
    },
    modalHeader: {
      gap: spacing.sm,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: spacing.xl,
      paddingBottom: spacing.md,
    },
    closeButton: {
      minWidth: 44,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modalTitle: {
      flex: 1,
      fontSize: 20,
      fontWeight: fontWeights.bold,
      color: colors.text,
    },
    searchWrap: {
      marginHorizontal: spacing.xl,
      marginTop: spacing.md,
    },
    listGroup: {
      flex: 1,
      marginHorizontal: spacing.xl,
      marginTop: spacing.md,
    },
    listContent: {
      paddingBottom: spacing.md,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: spacing.sm,
      paddingHorizontal: 0,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      gap: spacing.sm,
      minHeight: 60,
    },
    rowNameSelected: {
      fontWeight: fontWeights.semibold,
    },
  });
