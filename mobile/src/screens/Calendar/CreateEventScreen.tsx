import React, { useEffect, useMemo, useState } from 'react';
import {
  AccessibilityInfo,
  Alert,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { SanctuaryScreenShell } from '../../components/sanctuary/SanctuaryScreenShell';
import { useHousehold } from '../../context/HouseholdContext';
import { eventsApi, Event } from '../../api/eventsApi';
import { ChoreRotation } from '../../api/choresApi';
import { FormScreen, FormHeader, NameField, FormRow, FormInputRow, FormFooter } from '../../components/ui/Form';
import { ChipRow } from '../../components/ui/ChipRow';
import { PrimaryButton } from '../../components/PrimaryButton';
import { useThemeColors, useTheme, fontWeights, radii, spacing } from '../../theme';
import { Icon } from '../../components/ui/Icon';
import { useLanguage } from '../../context/LanguageContext';
import { invalidateCache, updateCached } from '../../utils/queryCache';
import { toBcp47Locale } from '../../utils/dateLocales';
import { format, startOfWeek } from 'date-fns';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '../../components/AppText';

/** Mirrors the snapshot shape cached by CalendarScreen — keep in sync. */
type CalendarSnapshot = { events: Event[]; chores: ChoreRotation[] };

// Event types with icons
const EVENT_TYPES = [
  { id: 'bill', labelKey: 'eventTypes.bill', icon: 'receipt' },
  { id: 'cleaning', labelKey: 'eventTypes.cleaning', icon: 'sparkle' },
  { id: 'social', labelKey: 'eventTypes.social', icon: 'people' },
  { id: 'meal', labelKey: 'eventTypes.meal', icon: 'fork' },
  { id: 'meeting', labelKey: 'eventTypes.meeting', icon: 'calendar' },
  { id: 'maintenance', labelKey: 'eventTypes.maintenance', icon: 'hammer' },
  { id: 'shopping', labelKey: 'eventTypes.shopping', icon: 'bag' },
  { id: 'trip', labelKey: 'eventTypes.trip', icon: 'car' },
  { id: 'birthday', labelKey: 'eventTypes.birthday', icon: 'gift' },
  { id: 'reminder', labelKey: 'eventTypes.reminder', icon: 'clock' },
  { id: 'other', labelKey: 'eventTypes.other', icon: 'more' },
] as const;

type EventType = typeof EVENT_TYPES[number]['id'];

export const CreateEventScreen: React.FC<{ navigation: any; route: any }> = ({ navigation, route }) => {
  const editingEvent: Event | undefined = route.params?.editingEvent;
  const preselectedDate: string | undefined = route.params?.preselectedDate;
  const isEditing = !!editingEvent;

  const { selectedHousehold } = useHousehold();
  const colors = useThemeColors();
  const { theme } = useTheme();
  const { t, language } = useLanguage();
  const intlLocale = useMemo(() => toBcp47Locale(language), [language]);
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active) setReduceMotion(enabled);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { active = false; subscription.remove(); };
  }, []);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<EventType>('other');
  const [date, setDate] = useState(preselectedDate ? new Date(preselectedDate) : new Date());
  const [time, setTime] = useState(new Date());
  const [endDate, setEndDate] = useState<Date | null>(null);
  const [endTime, setEndTime] = useState<Date | null>(null);
  const [saving, setSaving] = useState(false);
  const [activeSheet, setActiveSheet] = useState<'type' | 'start' | 'end' | null>(null);
  const [pickerPart, setPickerPart] = useState<'date' | 'time'>('date');

  // Pre-fill form when editing
  useEffect(() => {
    if (editingEvent) {
      setTitle(editingEvent.title);
      setDescription(editingEvent.description || '');
      setType(editingEvent.type);
      const eventDate = new Date(editingEvent.date);
      setDate(eventDate);
      setTime(eventDate);
      if (editingEvent.endDate) {
        const eventEndDate = new Date(editingEvent.endDate);
        setEndDate(eventEndDate);
        setEndTime(eventEndDate);
      }
    }
  }, [editingEvent]);

  const canSubmit = useMemo(() => title.trim().length > 0, [title]);

  const handleSave = async () => {
    if (!selectedHousehold) return;
    if (!canSubmit) {
      Alert.alert(t('common.error'), t('events.enterTitle'));
      return;
    }

    // Combine date and time
    const dateTime = new Date(date);
    dateTime.setHours(time.getHours());
    dateTime.setMinutes(time.getMinutes());
    dateTime.setSeconds(0);
    dateTime.setMilliseconds(0);

    // Combine end date and time if both are set
    let endDateTime: Date | undefined;
    if (endDate && endTime) {
      endDateTime = new Date(endDate);
      endDateTime.setHours(endTime.getHours());
      endDateTime.setMinutes(endTime.getMinutes());
      endDateTime.setSeconds(0);
      endDateTime.setMilliseconds(0);
    }

    const eventData = {
      householdId: selectedHousehold._id,
      title: title.trim(),
      description: description || undefined,
      type,
      date: dateTime.toISOString(),
      endDate: endDateTime?.toISOString(),
    };

    try {
      setSaving(true);
      const saved = isEditing && editingEvent
        ? await eventsApi.updateEvent(editingEvent._id, eventData)
        : await eventsApi.createEvent(eventData);

      // Patch the cached CalendarScreen snapshot so the list reflects the
      // change the instant we pop back — the subscribe() on that screen
      // runs its sync() handler synchronously. The focus-refetch that
      // follows reconciles any server-side tweaks (timestamps, creator
      // population, etc.).
      const weekKey = format(startOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd');
      const cacheKey = `calendar:${selectedHousehold._id}:${weekKey}`;
      updateCached<CalendarSnapshot>(cacheKey, (prev) => {
        if (isEditing && editingEvent) {
          return {
            ...prev,
            events: prev.events.map((e) => (e._id === saved._id ? saved : e)),
          };
        }
        if (prev.events.some((e) => e._id === saved._id)) return prev;
        return { ...prev, events: [saved, ...prev.events] };
      });

      // Home dashboard aggregates need the server to recompute — drop so
      // the next focus refetches fresh numbers.
      invalidateCache(`home:dashboard:${selectedHousehold._id}`);
      navigation.goBack();
    } catch (error: any) {
      Alert.alert(t('common.error'), error.response?.data?.error || t('alerts.somethingWentWrong'));
    } finally {
      setSaving(false);
    }
  };

  if (!selectedHousehold) {
    return (
      <SanctuaryScreenShell edges={['bottom']} innerStyle={styles.container}>
        <View style={styles.emptyContainer}>
          <AppText style={styles.emptyText}>{t('alerts.selectHousehold')}</AppText>
        </View>
      </SanctuaryScreenShell>
    );
  }

  const selectedEventType = EVENT_TYPES.find((eventType) => eventType.id === type) ?? EVENT_TYPES[EVENT_TYPES.length - 1];
  const startSummary = `${date.toLocaleDateString(intlLocale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })}, ${time.toLocaleTimeString(intlLocale, { hour: 'numeric', minute: '2-digit' })}`;
  const endSummary =
    endDate && endTime
      ? `${endDate.toLocaleDateString(intlLocale, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })}, ${endTime.toLocaleTimeString(intlLocale, { hour: 'numeric', minute: '2-digit' })}`
      : t('common.optional');

  return (
    <SanctuaryScreenShell edges={Platform.OS === 'android' ? ['top'] : []} innerStyle={styles.container}>
      <FormScreen>
        <FormHeader title={isEditing ? t('events.editEvent') : t('events.addEvent')}
          onCancel={() => { Keyboard.dismiss(); navigation.goBack(); }} />
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <TouchableWithoutFeedback
            onPress={Keyboard.dismiss}
            accessible={false}
            accessibilityRole="button"
            accessibilityLabel={t('common.dismissKeyboard')}
          >
            <View>
              <NameField label={t('events.eventTitle')} value={title} onChangeText={setTitle}
                placeholder={t('events.titlePlaceholder')} autoCapitalize="sentences" returnKeyType="done" autoFocus={!isEditing} />
              <FormRow label={t('events.eventType')} value={t(selectedEventType.labelKey)} onPress={() => setActiveSheet('type')} />
              <FormRow label={t('events.date')} value={startSummary}
                onPress={() => { setPickerPart('date'); setActiveSheet('start'); }} />
              <FormRow label={t('events.endDate')} value={endSummary}
                onPress={() => { setPickerPart('date'); setActiveSheet('end'); }} />
              <FormInputRow label={t('events.eventDescription')}
                value={description} onChangeText={setDescription} placeholder={t('events.descriptionPlaceholder')}
                autoCapitalize="sentences" multiline />
            </View>
          </TouchableWithoutFeedback>
        </ScrollView>

        <FormFooter title={isEditing ? t('common.save') : t('common.create')}
          onPress={() => { Keyboard.dismiss(); handleSave(); }} disabled={!canSubmit} loading={saving} />
      </FormScreen>

      <Modal
        visible={activeSheet !== null}
        transparent
        animationType={reduceMotion ? 'none' : 'fade'}
        onRequestClose={() => setActiveSheet(null)}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setActiveSheet(null)}
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
          />
          <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.md) }]} accessibilityViewIsModal>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <AppText style={styles.sheetTitle}>
                {activeSheet === 'type'
                  ? t('events.eventType')
                  : activeSheet === 'end'
                    ? t('events.endDate')
                    : t('events.date')}
              </AppText>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={t('common.close')}
                style={styles.closeButton}
                onPress={() => setActiveSheet(null)}
              >
                <Icon name="close" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {activeSheet === 'type' ? (
              <ScrollView contentContainerStyle={styles.typeList}>
                <View>
                  {EVENT_TYPES.map((eventType) => {
                    const selected = type === eventType.id;
                    return (
                      <TouchableOpacity
                        accessibilityRole="radio"
                        accessibilityState={{ checked: selected }}
                        key={eventType.id}
                        style={styles.typeRow}
                        onPress={() => {
                          setType(eventType.id);
                          setActiveSheet(null);
                        }}
                      >
                        <View style={styles.typeIcon}>
                          <Icon
                            name={eventType.icon}
                            size={20}
                            color={colors.textSecondary}
                          />
                        </View>
                        <AppText style={[styles.typeText, selected && styles.typeTextActive]}>
                          {t(eventType.labelKey)}
                        </AppText>
                        {selected ? <Icon name="check" size={22} color={colors.primary} /> : null}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </ScrollView>
            ) : null}

            {activeSheet === 'start' || activeSheet === 'end' ? (
              <View style={styles.pickerBody}>
                <ChipRow options={[{ value: 'date', label: t('events.date') }, { value: 'time', label: t('events.time') }]}
                  selected={pickerPart} onSelect={setPickerPart} inset={0} style={styles.pickerChoice} />

                <DateTimePicker
                  value={
                    activeSheet === 'end'
                      ? pickerPart === 'date'
                        ? endDate || date
                        : endTime || time
                      : pickerPart === 'date'
                        ? date
                        : time
                  }
                  mode={pickerPart}
                  display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                  themeVariant={theme}
                  onChange={(_, selectedValue) => {
                    if (!selectedValue) return;
                    if (activeSheet === 'end') {
                      if (pickerPart === 'date') {
                        setEndDate(selectedValue);
                        setEndTime((current) => current || new Date(time));
                      } else {
                        setEndTime(selectedValue);
                        setEndDate((current) => current || new Date(date));
                      }
                    } else if (pickerPart === 'date') {
                      setDate(selectedValue);
                    } else {
                      setTime(selectedValue);
                    }
                  }}
                />

                {activeSheet === 'end' ? (
                  <TouchableOpacity
                    accessibilityRole="button"
                    style={styles.clearEndButton}
                    onPress={() => {
                      setEndDate(null);
                      setEndTime(null);
                      setActiveSheet(null);
                    }}
                  >
                    <AppText style={styles.clearEndText}>{t('events.clearEnd')}</AppText>
                  </TouchableOpacity>
                ) : null}
                <PrimaryButton title={t('common.done')} onPress={() => setActiveSheet(null)} />
              </View>
            ) : null}
          </View>
        </View>
      </Modal>
    </SanctuaryScreenShell>
  );
};

const createStyles = (colors: ReturnType<typeof useThemeColors>) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas },
  scrollView: { flex: 1 },
  scrollContent: { paddingBottom: spacing.xl },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xxl
  },
  emptyText: { fontSize: 17, color: colors.textSecondary },
  sheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: colors.shadowStrong
  },
  sheet: {
    maxHeight: '86%',
    backgroundColor: colors.canvas,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingBottom: spacing.xl,
    overflow: 'hidden'
  },
  sheetHandle: {
    width: 36,
    height: spacing.xxs,
    borderRadius: radii.pill,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginTop: spacing.sm
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm
  },
  sheetTitle: {
    flex: 1,
    fontSize: 20,
    fontWeight: fontWeights.bold,
    color: colors.text
  },
  closeButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeList: { paddingVertical: spacing.sm },
  typeRow: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xl,
    gap: spacing.sm,
  },
  typeIcon: {
    width: 24,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeText: {
    flex: 1,
    fontSize: 17,
    color: colors.text
  },
  typeTextActive: { fontWeight: fontWeights.semibold },
  pickerBody: { paddingHorizontal: spacing.xl, paddingTop: spacing.md },
  pickerChoice: { marginBottom: spacing.sm },
  clearEndButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md
  },
  clearEndText: {
    color: colors.danger,
    fontSize: 14,
    fontWeight: fontWeights.semibold
  },
});
