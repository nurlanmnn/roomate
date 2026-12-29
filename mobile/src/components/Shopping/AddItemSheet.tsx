import React from 'react';
import {
  Modal,
  View,
  TouchableOpacity,
  Pressable,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Switch,
} from 'react-native';
import { useShoppingMotion } from './useShoppingMotion';
import { useLanguage } from '../../context/LanguageContext';
import { AppText } from '../AppText';
import { FormHeader, NameField, FormRow, FormInputRow, FormFooter } from '../ui/Form';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { useThemeColors, fontSizes, fontWeights, spacing, radii } from '../../theme';
import { HouseholdMember } from '../../api/householdsApi';
import { UnitPickerModal } from './UnitPickerModal';

interface AddItemSheetProps {
  visible: boolean;
  title: string;
  name: string;
  onNameChange: (v: string) => void;
  quantity: string;
  onQuantityChange: (v: string) => void;
  weight: string;
  onWeightChange: (v: string) => void;
  weightUnit: string;
  onWeightUnitChange: (v: string) => void;
  weightUnits: string[];
  isShared: boolean;
  onSharedChange: (shared: boolean) => void;
  ownerId: string;
  onOwnerSelect: (id: string) => void;
  members: HouseholdMember[];
  namePlaceholder: string;
  quantityPlaceholder: string;
  weightPlaceholder: string;
  unitPlaceholder: string;
  /** Modal title for unit list (defaults to unitPlaceholder) */
  unitPickerTitle?: string;
  /** Label for “clear unit” row (e.g. localized “None”) */
  noneUnitLabel?: string;
  sharedLabel: string;
  personalLabel: string;
  assignedToLabel: string;
  selectPersonLabel?: string;
  submitLabel: string;
  cancelLabel: string;
  onSubmit: () => void;
  onCancel: () => void;
  onClose: () => void;
  submitting?: boolean;
  submitDisabled?: boolean;
}

export const AddItemSheet: React.FC<AddItemSheetProps> = (props) => {
  const {
    visible,
    title,
    name,
    onNameChange,
    quantity,
    onQuantityChange,
    weight,
    onWeightChange,
    weightUnit,
    onWeightUnitChange,
    weightUnits,
    isShared,
    onSharedChange,
    ownerId,
    onOwnerSelect,
    members,
    namePlaceholder,
    quantityPlaceholder,
    weightPlaceholder,
    unitPlaceholder,
    unitPickerTitle,
    noneUnitLabel,
    sharedLabel,
    personalLabel,
    assignedToLabel,
    selectPersonLabel,
    submitLabel,
    cancelLabel,
    onSubmit,
    onCancel,
    onClose,
    submitting = false,
    submitDisabled = false,
  } = props;

  const { t } = useLanguage();
  const colors = useThemeColors();
  const reduceMotion = useShoppingMotion();
  const [unitModalVisible, setUnitModalVisible] = React.useState(false);

  React.useEffect(() => {
    if (!visible) setUnitModalVisible(false);
  }, [visible]);

  const styles = React.useMemo(() => StyleSheet.create({
    overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.shadowStrong },
    sheet: { backgroundColor: colors.canvas, borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl, maxHeight: '88%' },
    handle: { width: 36, height: spacing.xxs, borderRadius: radii.pill, backgroundColor: colors.border, alignSelf: 'center', marginTop: spacing.sm },
    scroll: { flexGrow: 0 },
    scrollContent: { paddingBottom: spacing.xl },
    owners: { marginHorizontal: spacing.xl },
    ownerLabel: { fontSize: fontSizes.sm, fontWeight: fontWeights.semibold, color: colors.textSecondary, marginTop: spacing.lg, marginBottom: spacing.sm },
    ownerRow: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
    ownerText: { flex: 1, fontSize: 17, color: colors.text },
    ownerTextSelected: { color: colors.primary, fontWeight: fontWeights.semibold },
  }), [colors]);

  return (
    <Modal visible={visible} animationType={reduceMotion ? 'none' : 'slide'} transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
        <View style={styles.overlay}>
          <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={cancelLabel} onPress={onClose} />
          <View style={styles.sheet} accessibilityViewIsModal>
            <View style={styles.handle} />
            <FormHeader title={title} onCancel={onCancel} />
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <NameField value={name} onChangeText={onNameChange} label={namePlaceholder}
                placeholder={namePlaceholder} autoCapitalize="words" autoFocus />
              <FormInputRow value={quantity} onChangeText={(text) => onQuantityChange(text.replace(/[^0-9]/g, ''))}
                label={quantityPlaceholder} placeholder={t('common.optional')} keyboardType="number-pad" />
              <FormInputRow value={weight} onChangeText={(text) => onWeightChange(text.replace(/[^0-9]/g, ''))}
                label={weightPlaceholder} placeholder={t('common.optional')} keyboardType="number-pad" />
              <View accessible accessibilityRole="button"
                accessibilityLabel={`${unitPlaceholder}: ${weightUnit || noneUnitLabel || '—'}`}
                accessibilityState={{ expanded: unitModalVisible }} onAccessibilityTap={() => setUnitModalVisible(true)}>
                <FormRow label={unitPlaceholder} value={weightUnit || noneUnitLabel || '—'}
                  onPress={() => setUnitModalVisible(true)} />
              </View>
              <FormRow label={sharedLabel}>
                <Switch value={isShared} onValueChange={onSharedChange}
                  accessibilityLabel={sharedLabel}
                  trackColor={{ false: colors.border, true: colors.primary }} />
              </FormRow>
              {!isShared && members.length > 0 && (
                <View style={styles.owners}>
                  <AppText style={styles.ownerLabel}>{selectPersonLabel ?? assignedToLabel}</AppText>
                  {members.map((member) => (
                    <TouchableOpacity key={member._id} accessibilityRole="radio"
                      accessibilityState={{ checked: ownerId === member._id }} style={styles.ownerRow}
                      onPress={() => onOwnerSelect(member._id)} activeOpacity={0.7}>
                      <Avatar name={member.name} uri={member.avatarUrl} size={32} />
                      <AppText style={[styles.ownerText, ownerId === member._id && styles.ownerTextSelected]}>{member.name}</AppText>
                      {ownerId === member._id ? <Icon name="check" size={22} color={colors.primary} /> : null}
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </ScrollView>
            <FormFooter title={submitLabel} loading={submitting} onPress={onSubmit} disabled={submitDisabled || submitting} />
          </View>
        </View>
      </KeyboardAvoidingView>
      <UnitPickerModal
        visible={unitModalVisible}
        onClose={() => setUnitModalVisible(false)}
        selectedValue={weightUnit}
        onSelect={onWeightUnitChange}
        units={weightUnits}
        title={unitPickerTitle ?? unitPlaceholder}
        noneLabel={noneUnitLabel ?? '—'}
        cancelLabel={cancelLabel}
      />
    </Modal>
  );
};
