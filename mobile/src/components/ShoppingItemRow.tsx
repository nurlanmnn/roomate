import React from 'react';
import { Pressable, View, TouchableOpacity, StyleSheet } from 'react-native';
import { AppText } from './AppText';
import { Ionicons } from '@expo/vector-icons';
import { ShoppingItem } from '../api/shoppingApi';
import { useLanguage } from '../context/LanguageContext';
import { useThemeColors, spacing } from '../theme';
import { ShoppingSwipeableRow } from './Shopping/ShoppingSwipeableRow';

interface ShoppingItemRowProps {
  item: ShoppingItem;
  onToggle: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  isLast?: boolean;
}

const ShoppingItemRowComponent: React.FC<ShoppingItemRowProps> = ({
  item, onToggle, onEdit, onDelete, isLast = false,
}) => {
  const colors = useThemeColors();
  const { t } = useLanguage();
  const details = [
    item.quantity && Number(item.quantity) !== 1 ? `×${item.quantity}` : '',
    item.weight ? `${item.weight}${item.weightUnit ? ` ${item.weightUnit}` : ''}` : '',
    item.isShared ? '' : item.ownerId?.name ?? '',
  ].filter(Boolean).join(' · ');
  const checkbox = (
    <TouchableOpacity
      onPress={onToggle}
      style={styles.target}
      accessibilityRole="checkbox"
      accessibilityLabel={`${item.name}, ${t(item.completed ? 'shopping.completed' : 'shopping.active')}`}
      accessibilityState={{ checked: item.completed }}
    >
      <View style={[styles.checkbox, { borderColor: item.completed ? colors.primary : colors.textTertiary, backgroundColor: item.completed ? colors.primary : colors.canvas }]}>
        {item.completed ? <Ionicons name="checkmark" size={16} color={colors.onPrimary} /> : null}
      </View>
    </TouchableOpacity>
  );
  return (
    <ShoppingSwipeableRow onSwipeLeft={onDelete} onSwipeRight={!item.completed ? onToggle : undefined} disabled={item.completed}>
      <View style={{ paddingHorizontal: spacing.xl, backgroundColor: colors.canvas }}>
      <View style={[
        { backgroundColor: colors.canvas },
        !isLast && styles.separator,
        !isLast && { borderBottomColor: colors.border },
      ]}>
        <View style={styles.row}>
          {checkbox}
          <Pressable
            style={styles.content}
            onPress={onEdit}
            disabled={!onEdit}
            accessibilityRole={onEdit ? 'button' : undefined}
            accessibilityLabel={[item.name, details].filter(Boolean).join(', ')}
            accessibilityHint={onEdit ? t('shopping.editItem') : undefined}
            accessibilityActions={[
              ...(onEdit ? [{ name: 'edit', label: t('common.edit') }] : []),
              ...(onDelete ? [{ name: 'delete', label: t('common.delete') }] : []),
            ]}
            onAccessibilityAction={({ nativeEvent }) => {
              if (nativeEvent.actionName === 'edit') onEdit?.();
              if (nativeEvent.actionName === 'delete') onDelete?.();
            }}
          >
            <AppText
              style={[
                styles.name,
                { color: item.completed ? colors.textSecondary : colors.text },
              ]}
            >
              {item.name}
            </AppText>
            {details ? <AppText style={[styles.details, { color: colors.textSecondary }]}>{details}</AppText> : null}
          </Pressable>
        </View>
      </View>
      </View>
    </ShoppingSwipeableRow>
  );
};

const styles = StyleSheet.create({
  // The 24pt circle sits on the text edge inside its 44pt target.
  target: { width: 44, height: 44, marginLeft: -10, marginRight: -4, alignItems: 'center', justifyContent: 'center' },
  checkbox: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.8, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 60, paddingVertical: 8 },
  content: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { flex: 1, minWidth: 0, fontSize: 17, lineHeight: 22 },
  details: { maxWidth: '45%', flexShrink: 1, fontSize: 15, lineHeight: 20, textAlign: 'right' },
  separator: { borderBottomWidth: StyleSheet.hairlineWidth },
});

// Compare the rendered item fields and row position.
export const ShoppingItemRow = React.memo(
  ShoppingItemRowComponent,
  (prev, next) =>
    prev.item._id === next.item._id &&
    prev.item.name === next.item.name &&
    prev.item.completed === next.item.completed &&
    prev.item.quantity === next.item.quantity &&
    prev.item.weight === next.item.weight &&
    prev.item.weightUnit === next.item.weightUnit &&
    prev.item.isShared === next.item.isShared &&
    prev.item.ownerId?.name === next.item.ownerId?.name &&
    prev.isLast === next.isLast
);
