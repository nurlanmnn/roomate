import React from 'react';
import {
  TouchableOpacity,
  ScrollView,
  Keyboard,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '../ui/Icon';
import { BottomSheetModal } from '../ui/BottomSheetModal';
import { FormHeader } from '../ui/Form';
import { AppText } from '../AppText';
import { useThemeColors, fontWeights, spacing } from '../../theme';

const ROW_HEIGHT = 60;
const MAX_LIST_HEIGHT = 320;

export type UnitPickerRow = { key: string; label: string };

interface UnitPickerModalProps {
  visible: boolean;
  onClose: () => void;
  /** Current selection (empty string = none) */
  selectedValue: string;
  onSelect: (value: string) => void;
  units: string[];
  title: string;
  noneLabel: string;
  cancelLabel: string;
}

/**
 * Separate modal for unit selection — avoids nested ScrollViews inside bottom sheets,
 * which causes scroll jank on iOS.
 */
export const UnitPickerModal: React.FC<UnitPickerModalProps> = ({
  visible,
  onClose,
  selectedValue,
  onSelect,
  units,
  title,
  noneLabel,
  cancelLabel,
}) => {
  const colors = useThemeColors('paper');
  const insets = useSafeAreaInsets();

  const data = React.useMemo<UnitPickerRow[]>(
    () => [{ key: '', label: noneLabel }, ...units.map((u) => ({ key: u, label: u }))],
    [units, noneLabel]
  );

  React.useEffect(() => {
    if (visible) Keyboard.dismiss();
  }, [visible]);

  const styles = React.useMemo(
    () =>
      StyleSheet.create({
        sheet: {
          backgroundColor: colors.canvas,
          paddingBottom: Math.max(insets.bottom, spacing.md),
          maxHeight: '55%',
        },
        list: { maxHeight: MAX_LIST_HEIGHT, flexGrow: 0, flexShrink: 1 },
        row: {
          minHeight: ROW_HEIGHT,
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          paddingVertical: spacing.sm,
          paddingHorizontal: spacing.xl,
          justifyContent: 'space-between',
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
        },
        rowSelected: {
          backgroundColor: colors.tint,
        },
        rowText: {
          flex: 1,
          fontSize: 17,
          color: colors.text,
        },
        rowTextSelected: {
          fontWeight: fontWeights.semibold,
          color: colors.primary,
        },
      }),
    [colors, insets.bottom]
  );

  const renderItem = React.useCallback(
    ({ item }: { item: UnitPickerRow }) => {
      const selected = selectedValue === item.key;
      return (
        <TouchableOpacity
          key={item.key === '' ? '__none__' : item.key}
          accessibilityRole="radio"
          accessibilityState={{ checked: selected }}
          style={[styles.row, selected && styles.rowSelected]}
          onPress={() => {
            onSelect(item.key);
            onClose();
          }}
          activeOpacity={0.7}
        >
          <AppText style={[styles.rowText, selected && styles.rowTextSelected]}>{item.label}</AppText>
          {selected ? <Icon name="check" size={22} color={colors.primary} /> : null}
        </TouchableOpacity>
      );
    },
    [selectedValue, onSelect, onClose, styles, colors.primary]
  );

  return (
    <BottomSheetModal visible={visible} onClose={onClose} closeLabel={cancelLabel} style={styles.sheet}>
      <FormHeader title={title} onCancel={onClose} />
      <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
        {data.map((item) => renderItem({ item }))}
      </ScrollView>
    </BottomSheetModal>
  );
};
