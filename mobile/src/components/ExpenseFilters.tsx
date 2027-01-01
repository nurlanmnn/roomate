import type { ScrollViewInstance } from 'react-native';
import { Icon } from './ui/Icon';
import DateTimePicker from '@react-native-community/datetimepicker';
import React, { useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EXPENSE_CATEGORIES, getExpenseCategoryLabel } from '../constants/expenseCategories';
import { useLanguage } from '../context/LanguageContext';
import { fontSizes, fontWeights, radii, spacing, useTheme, useThemeColors } from '../theme';
import { toBcp47Locale } from '../utils/dateLocales';
import { cleanAmountInput } from '../utils/money';
import { AppText } from './AppText';
import { BottomSheetModal } from './ui/BottomSheetModal';
import { FormFooter, FormHeader, FormInputRow, FormRow } from './ui/Form';
import { HeaderIconButton } from './ui/ScreenHeader';

export type SortOption = 'newest' | 'oldest' | 'amount' | 'category';
export type GroupByOption = 'none' | 'date' | 'category' | 'person';

export interface ExpenseFilters {
  search: string;
  dateFrom?: Date;
  dateTo?: Date;
  category?: string;
  personId?: string;
  amountMin?: string;
  amountMax?: string;
  sortBy: SortOption;
  groupBy: GroupByOption;
}

interface ExpenseFiltersProps {
  filters: ExpenseFilters;
  onFiltersChange: (filters: ExpenseFilters) => void;
  memberNames: { id: string; name: string; }[];
  /** Lighter bar when nested inside a group card */
  embedded?: boolean;
}

export const ExpenseFilters: React.FC<ExpenseFiltersProps> = ({
  filters,
  onFiltersChange,
  memberNames,
  embedded = false,
}) => {
  const colors = useThemeColors();
  const { theme } = useTheme();
  const { t, language } = useLanguage();
  const insets = useSafeAreaInsets();
  const filterScrollRef = useRef<ScrollViewInstance>(null);
  const filterScrollYRef = useRef(0);
  const [showFilters, setShowFilters] = useState(false);
  const [showDateFromPicker, setShowDateFromPicker] = useState(false); // Android dialog
  const [showDateToPicker, setShowDateToPicker] = useState(false); // Android dialog
  const [iosActiveDatePicker, setIosActiveDatePicker] = useState<'from' | 'to' | null>(null);
  const [showSortPicker, setShowSortPicker] = useState(false);
  const [activePicker, setActivePicker] = useState<null | 'category' | 'person' | 'groupBy'>(null);

  /** What is being chosen in the sheet. The list behind only changes on Apply. */
  const [draft, setDraft] = useState(filters);
  const openFiltersModal = () => {
    setDraft(filters);
    setShowFilters(true);
  };
  const applyFilters = () => {
    onFiltersChange(draft);
    closeFiltersModal();
  };

  const closeFiltersModal = () => {
    Keyboard.dismiss();
    setActivePicker(null);
    setIosActiveDatePicker(null);
    setShowDateFromPicker(false);
    setShowDateToPicker(false);
    setShowFilters(false);
  };

  const closeSortModal = () => {
    Keyboard.dismiss();
    setShowSortPicker(false);
  };

  const styles = useMemo(() => StyleSheet.create({
    filterBar: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    filterBarEmbedded: {
      backgroundColor: 'transparent',
      borderBottomWidth: 0,
      paddingHorizontal: 0,
      paddingVertical: 0,
    },
    filterButton: {
      minHeight: 44,
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
      borderRadius: 22,
      backgroundColor: colors.tint,
    },
    filterButtonActive: {
      backgroundColor: colors.primary,
    },
    filterButtonText: {
      flexShrink: 1,
      fontSize: fontSizes.sm,
      color: colors.text,
      fontWeight: fontWeights.semibold,
    },
    filterButtonTextActive: {
      color: colors.onPrimary,
    },
    sortButton: {
      minHeight: 44,
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
      borderRadius: 22,
      backgroundColor: colors.tint,
    },
    sortButtonText: {
      flexShrink: 1,
      fontSize: fontSizes.sm,
      color: colors.text,
      fontWeight: fontWeights.semibold,
    },
    modalContent: {
      maxHeight: '90%',
      paddingTop: spacing.lg,
    },
    modalHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: spacing.xl,
      paddingBottom: spacing.sm,
    },
    modalTitle: {
      flexShrink: 1,
      fontSize: 20,
      fontWeight: fontWeights.bold,
      color: colors.text,
    },
    filterContent: {
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.md,
    },
    optionItem: {
      minHeight: 56,
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.sm,
      borderRadius: radii.md,
      marginBottom: spacing.xs,
      gap: spacing.sm,
    },
    optionText: {
      flex: 1,
      fontSize: fontSizes.md,
      color: colors.text,
    },
    sheet: { maxHeight: '90%', backgroundColor: colors.canvas },
    scroll: { flexGrow: 0, flexShrink: 1 },
    content: { paddingBottom: spacing.xl },
    pickerContent: { paddingBottom: Math.max(insets.bottom, spacing.md) },
    pickerHeader: {
      flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
      paddingHorizontal: spacing.xl, paddingTop: spacing.lg, paddingBottom: spacing.sm,
    },
    pickerTitle: { flex: 1, fontSize: 20, fontWeight: fontWeights.bold, color: colors.text },
    pickerRow: {
      minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
      paddingHorizontal: spacing.xl, paddingVertical: spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
    },
    pickerText: { flex: 1, fontSize: 17, color: colors.text },
    pickerTextSelected: { color: colors.primary, fontWeight: fontWeights.semibold },
    datePickerHeader: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
      gap: spacing.sm, paddingHorizontal: spacing.xl,
    },
    datePickerTitle: { flex: 1, fontSize: 17, color: colors.text },
    textButton: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
    textButtonText: { fontSize: 17, color: colors.primary },
  }), [colors, insets.bottom]);

  const updateFilter = (key: keyof ExpenseFilters, value: any) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const clearFilters = () => setDraft({ search: '', sortBy: 'newest', groupBy: 'none' });

  const isActive = (f: ExpenseFilters) => Boolean(f.search.trim() || f.dateFrom || f.dateTo || f.category ||
    f.personId || f.amountMin || f.amountMax || f.sortBy !== 'newest' || f.groupBy !== 'none');
  const hasActiveFilters = isActive(filters);

  const groupByLabel = (option: GroupByOption) => option === 'none' ? t('expenses.none')
    : option === 'date' ? t('expenses.byDate')
      : option === 'category' ? t('expenses.byCategory') : t('expenses.byPerson');

  const pickerOptions = activePicker === 'category'
    ? [{ value: '', label: t('expenses.allCategories') },
      ...EXPENSE_CATEGORIES.map((cat) => ({ value: cat.id, label: getExpenseCategoryLabel(t, cat.id) }))]
    : activePicker === 'person'
      ? [{ value: '', label: t('expenses.allPeople') }, ...memberNames.map((m) => ({ value: m.id, label: m.name }))]
      : (['none', 'date', 'category', 'person'] as GroupByOption[]).map((value) => ({ value, label: groupByLabel(value) }));
  const pickerValue = activePicker === 'category' ? draft.category || ''
    : activePicker === 'person' ? draft.personId || '' : draft.groupBy;

  const openPicker = (picker: 'category' | 'person' | 'groupBy') => {
    Keyboard.dismiss();
    setActivePicker(picker);
  };

  const activeDateKey = iosActiveDatePicker === 'to' ? 'dateTo' : 'dateFrom';
  const activeDate = draft[activeDateKey];

  const toggleDatePicker = (part: 'from' | 'to') => {
    Keyboard.dismiss();
    if (Platform.OS === 'ios') {
      if (iosActiveDatePicker === part) {
        setIosActiveDatePicker(null);
      } else {
        setIosActiveDatePicker(part);
      }
    } else if (part === 'from') {
      setShowDateFromPicker(!showDateFromPicker);
    } else {
      setShowDateToPicker(!showDateToPicker);
    }
  };

  return (
    <>
      <View style={[styles.filterBar, embedded && styles.filterBarEmbedded]}>
        <TouchableOpacity accessibilityRole="button" hitSlop={8}
          accessibilityState={{ selected: Boolean(hasActiveFilters), expanded: showFilters }}
          style={[styles.filterButton, hasActiveFilters && styles.filterButtonActive]}
          onPress={openFiltersModal}
          activeOpacity={0.8}
        >
          <Icon
            name="sliders"
            size={18}
            color={hasActiveFilters ? colors.onPrimary : colors.text}
          />
          <AppText style={[styles.filterButtonText, hasActiveFilters && styles.filterButtonTextActive]}>
            {t('expenses.filters')}
          </AppText>
          {hasActiveFilters && <Icon name="check" size={18} color={colors.onPrimary} />}
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" hitSlop={8}
          accessibilityState={{ expanded: showSortPicker }}
          style={styles.sortButton}
          onPress={() => setShowSortPicker(true)}
          activeOpacity={0.8}
        >
          <Icon name="sort" size={18} color={colors.text} />
          <AppText style={styles.sortButtonText}>
            {filters.sortBy === 'newest' ? t('expenses.newest') :
              filters.sortBy === 'oldest' ? t('expenses.oldest') :
                filters.sortBy === 'amount' ? t('expenses.amount') : t('expenses.category')}
          </AppText>
          <Icon name="chevron-down" size={14} color={colors.textTertiary} />
        </TouchableOpacity>
      </View>

      {/* Filters Modal */}
      <BottomSheetModal visible={showFilters} onClose={closeFiltersModal} closeLabel={t('common.close')}
        style={styles.sheet}>
        {activePicker ? (
          <>
            <View style={styles.pickerHeader}>
              <HeaderIconButton icon="chevron-left" accessibilityLabel={t('common.back')}
                onPress={() => { Keyboard.dismiss(); setActivePicker(null); }} />
              <AppText accessibilityRole="header" style={styles.pickerTitle}>
                {activePicker === 'category' ? t('expenses.selectCategory')
                  : activePicker === 'person' ? t('expenses.selectPerson') : t('expenses.groupBy')}
              </AppText>
            </View>
            <ScrollView style={styles.scroll} contentContainerStyle={styles.pickerContent}
              keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
              {pickerOptions.map((option) => {
                const selected = pickerValue === option.value;
                return (
                  <TouchableOpacity key={option.value} accessibilityRole="radio"
                    accessibilityLabel={option.label} accessibilityState={{ checked: selected }}
                    style={styles.pickerRow} activeOpacity={0.7}
                    onPress={() => {
                      updateFilter(activePicker === 'person' ? 'personId' : activePicker,
                        option.value || undefined);
                      setActivePicker(null);
                    }}>
                    <AppText style={[styles.pickerText, selected && styles.pickerTextSelected]}>{option.label}</AppText>
                    {selected ? <Icon name="check" size={22} color={colors.primary} /> : null}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </>
        ) : (
          <>
            <FormHeader title={t('expenses.filters')} onCancel={closeFiltersModal} />
            <ScrollView ref={filterScrollRef} style={styles.scroll} contentContainerStyle={styles.content}
              contentOffset={{ x: 0, y: filterScrollYRef.current }}
              showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
              onScroll={(e) => { filterScrollYRef.current = e.nativeEvent.contentOffset.y; }}
              scrollEventThrottle={16}>
              <FormInputRow label={t('common.search')} value={draft.search}
                onChangeText={(text) => updateFilter('search', text)}
                placeholder={t('common.optional')} returnKeyType="search" />
              <View accessible accessibilityRole="button"
                accessibilityLabel={`${t('time.from')}: ${draft.dateFrom ? draft.dateFrom.toLocaleDateString(toBcp47Locale(language)) : t('common.optional')}`}
                accessibilityState={{ expanded: iosActiveDatePicker === 'from' || showDateFromPicker }}
                onAccessibilityTap={() => toggleDatePicker('from')}>
                <FormRow label={t('time.from')}
                  value={draft.dateFrom ? draft.dateFrom.toLocaleDateString(toBcp47Locale(language)) : t('common.optional')}
                  onPress={() => toggleDatePicker('from')} />
              </View>
              <View accessible accessibilityRole="button"
                accessibilityLabel={`${t('time.to')}: ${draft.dateTo ? draft.dateTo.toLocaleDateString(toBcp47Locale(language)) : t('common.optional')}`}
                accessibilityState={{ expanded: iosActiveDatePicker === 'to' || showDateToPicker }}
                onAccessibilityTap={() => toggleDatePicker('to')}>
                <FormRow label={t('time.to')}
                  value={draft.dateTo ? draft.dateTo.toLocaleDateString(toBcp47Locale(language)) : t('common.optional')}
                  onPress={() => toggleDatePicker('to')} />
              </View>
              {/* iOS date picker must stay inside the modal. */}
              {Platform.OS === 'ios' && iosActiveDatePicker ? (
                <View onLayout={(e) => filterScrollRef.current?.scrollTo({ y: e.nativeEvent.layout.y, animated: true })}>
                  <View style={styles.datePickerHeader}>
                    <AppText style={styles.datePickerTitle}>
                      {iosActiveDatePicker === 'from' ? t('expenses.fromDate') : t('expenses.toDate')}
                    </AppText>
                    {activeDate ? (
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('expenses.clearDate')}
                        style={styles.textButton}
                        onPress={() => { updateFilter(activeDateKey, undefined); setIosActiveDatePicker(null); }}>
                        <AppText style={styles.textButtonText}>{t('expenses.clearDate')}</AppText>
                      </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('common.done')}
                      style={styles.textButton}
                      onPress={() => {
                        // The wheel starts on today, so Done without turning it means today.
                        if (!activeDate) updateFilter(activeDateKey, new Date());
                        setIosActiveDatePicker(null);
                      }}>
                      <AppText style={styles.textButtonText}>{t('common.done')}</AppText>
                    </TouchableOpacity>
                  </View>
                  <DateTimePicker
                    value={activeDate || new Date()}
                    mode="date" display="spinner" themeVariant={theme}
                    onChange={(_event, date) => {
                      if (date) updateFilter(activeDateKey, date);
                    }} />
                </View>
              ) : null}
              <FormRow label={t('expenses.category')}
                value={draft.category ? getExpenseCategoryLabel(t, draft.category) : t('expenses.allCategories')}
                onPress={() => openPicker('category')} />
              <FormRow label={t('expenses.person')}
                value={draft.personId ? memberNames.find((m) => m.id === draft.personId)?.name : t('expenses.allPeople')}
                onPress={() => openPicker('person')} />
              <FormInputRow label={t('expenses.minAmount')}
                value={draft.amountMin || ''} placeholder={t('common.optional')} keyboardType="decimal-pad"
                onChangeText={(text) => updateFilter('amountMin', cleanAmountInput(text))} />
              <FormInputRow label={t('expenses.maxAmount')}
                value={draft.amountMax || ''} placeholder={t('common.optional')} keyboardType="decimal-pad"
                onChangeText={(text) => updateFilter('amountMax', cleanAmountInput(text))} />
              <FormRow label={t('expenses.groupBy')} value={groupByLabel(draft.groupBy)}
                onPress={() => openPicker('groupBy')} />
            </ScrollView>
            <FormFooter title={t('expenses.apply')} onPress={applyFilters}>
              {isActive(draft) ? (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('expenses.clearAll')}
                  style={styles.textButton} onPress={() => { Keyboard.dismiss(); clearFilters(); }}>
                  <AppText style={styles.textButtonText}>{t('expenses.clearAll')}</AppText>
                </TouchableOpacity>
              ) : null}
            </FormFooter>
          </>
        )}
      </BottomSheetModal>

      {/* Date Pickers */}
      {Platform.OS !== 'ios' && showDateFromPicker && (
        <DateTimePicker
          value={draft.dateFrom || new Date()}
          mode="date"
          display="default"
          themeVariant={theme}
          onChange={(event, date) => {
            setShowDateFromPicker(false);
            if (date) updateFilter('dateFrom', date);
          }}
        />
      )}
      {Platform.OS !== 'ios' && showDateToPicker && (
        <DateTimePicker
          value={draft.dateTo || new Date()}
          mode="date"
          display="default"
          themeVariant={theme}
          onChange={(event, date) => {
            setShowDateToPicker(false);
            if (date) updateFilter('dateTo', date);
          }}
        />
      )}

      {/* Sort Picker Modal */}
      <BottomSheetModal visible={showSortPicker} onClose={closeSortModal} closeLabel={t('common.close')}
        style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <AppText style={styles.modalTitle}>{t('expenses.sortBy')}</AppText>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('common.close')} hitSlop={12} onPress={closeSortModal}>
                  <Icon name="close" size={24} color={colors.text} />
                </TouchableOpacity>
              </View>
              <ScrollView style={styles.filterContent} keyboardShouldPersistTaps="handled">
                {(['newest', 'oldest', 'amount', 'category'] as SortOption[]).map((option) => (
                  <TouchableOpacity accessibilityRole="button" hitSlop={8}
                    accessibilityState={{ selected: filters.sortBy === option }}
                    key={option}
                    style={styles.optionItem}
                    activeOpacity={0.7}
                    onPress={() => {
                      onFiltersChange({ ...filters, sortBy: option });
                      setShowSortPicker(false);
                    }}
                  >
                    <AppText style={styles.optionText}>
                      {option === 'newest' ? t('expenses.newestFirst') :
                        option === 'oldest' ? t('expenses.oldestFirst') :
                          option === 'amount' ? t('expenses.amountHighToLow') : t('expenses.category')}
                    </AppText>
                    {filters.sortBy === option && (
                      <Icon name="check-circle" size={20} color={colors.primary} />
                    )}
                  </TouchableOpacity>
                ))}
              </ScrollView>
      </BottomSheetModal>

    </>
  );
};
