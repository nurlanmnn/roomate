import React from 'react';
import {
  Modal,
  View,
  Pressable,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
} from 'react-native';
import { useShoppingMotion } from './useShoppingMotion';
import { FormHeader, NameField, FormFooter } from '../ui/Form';
import { useThemeColors, spacing, radii } from '../../theme';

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
  const reduceMotion = useShoppingMotion();
  const styles = React.useMemo(() => StyleSheet.create({
    overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.shadowStrong },
    sheet: { backgroundColor: colors.canvas, borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl, paddingTop: spacing.md, maxHeight: '90%' },
    handle: { width: 36, height: spacing.xxs, borderRadius: radii.pill, backgroundColor: colors.border, alignSelf: 'center' },
  }), [colors]);

  return (
    <Modal
      visible={visible}
      animationType={reduceMotion ? 'none' : 'slide'}
      transparent
      onRequestClose={() => {
        Keyboard.dismiss();
        onClose();
      }}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
        <View style={styles.overlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityRole="button"
            accessibilityLabel={cancelLabel}
            onPress={() => { Keyboard.dismiss(); onClose(); }}
          />
          <View style={styles.sheet} accessibilityViewIsModal>
            <View style={styles.handle} />
            <FormHeader title={title} onCancel={() => { Keyboard.dismiss(); onCancel(); }} />
            <ScrollView style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <NameField value={name} onChangeText={onNameChange} label={placeholder}
                placeholder={placeholder} autoCapitalize="words" autoFocus={!isEditing} />
            </ScrollView>
            <FormFooter title={submitLabel} onPress={() => { Keyboard.dismiss(); onSubmit(); }} disabled={!name.trim()} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};
