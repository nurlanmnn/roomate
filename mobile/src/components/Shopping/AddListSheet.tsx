import React from 'react';
import { StyleSheet, ScrollView } from 'react-native';
import { BottomSheetModal } from '../ui/BottomSheetModal';
import { FormHeader, NameField, FormFooter } from '../ui/Form';
import { useThemeColors } from '../../theme';

interface AddListSheetProps {
  visible: boolean;
  title: string;
  name: string;
  onNameChange: (value: string) => void;
  placeholder: string;
  submitLabel: string;
  cancelLabel: string;
  onSubmit: () => void;
  onCancel: () => void;
  onClose: () => void;
  isEditing?: boolean;
}

export const AddListSheet: React.FC<AddListSheetProps> = ({
  visible,
  title,
  name,
  onNameChange,
  placeholder,
  submitLabel,
  cancelLabel,
  onSubmit,
  onCancel,
  onClose,
  isEditing = false,
}) => {
  const colors = useThemeColors();
  const styles = React.useMemo(() => StyleSheet.create({
    sheet: { backgroundColor: colors.canvas, maxHeight: '90%' },
    scroll: { flexGrow: 0, flexShrink: 1 },
  }), [colors]);

  return (
    <BottomSheetModal visible={visible} onClose={onClose} closeLabel={cancelLabel} style={styles.sheet}>
      <FormHeader title={title} onCancel={onCancel} />
      <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <NameField value={name} onChangeText={onNameChange} label={placeholder}
          placeholder={placeholder} autoCapitalize="words" autoFocus={!isEditing} />
      </ScrollView>
      <FormFooter title={submitLabel} onPress={onSubmit} disabled={!name.trim()} />
    </BottomSheetModal>
  );
};
