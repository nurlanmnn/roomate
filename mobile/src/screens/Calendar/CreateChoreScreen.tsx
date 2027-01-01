import type { ViewInstance, ScrollViewInstance } from 'react-native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Alert,
  Dimensions,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { SanctuaryScreenShell } from '../../components/sanctuary/SanctuaryScreenShell';
import { useHousehold } from '../../context/HouseholdContext';
import { useLanguage } from '../../context/LanguageContext';
import { choresApi, ChoreRotation, ChoreFrequency } from '../../api/choresApi';
import { HouseholdMember } from '../../api/householdsApi';
import { FormScreen, FormHeader, NameField, FormRow, FormFooter } from '../../components/ui/Form';
import { ChipRow } from '../../components/ui/ChipRow';
import { AppText } from '../../components/AppText';
import { useThemeColors, useTheme, fontWeights, spacing } from '../../theme';
import { CheckCircle } from '../../components/ui/ListRow';
import { Icon } from '../../components/ui/Icon';
import { startOfWeek, format } from 'date-fns';
import { getDateFnsLocale, shortDatePattern } from '../../utils/dateLocales';
import { fromServerDay, toServerDay } from '../../utils/choreSchedule';
import DateTimePicker from '@react-native-community/datetimepicker';
import { invalidateCache } from '../../utils/queryCache';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TEXT_LIMITS } from '../../constants/limits';

export const CreateChoreScreen: React.FC<{ navigation: any; route: any }> = ({ navigation, route }) => {
  const editingChore: ChoreRotation | undefined = route.params?.editingChore;
  const isEditing = !!editingChore;

  const { selectedHousehold } = useHousehold();
  const { t, language } = useLanguage();
  const dateFnsLocale = useMemo(() => getDateFnsLocale(language), [language]);
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const { theme } = useTheme();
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

  const [name, setName] = useState('');
  const [frequency, setFrequency] = useState<ChoreFrequency>('weekly');
  const [rotationOrder, setRotationOrder] = useState<HouseholdMember[]>([]);
  const [startDate, setStartDate] = useState(startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollYRef = useRef(0);
  const fieldRefs = useRef<Record<string, ViewInstance | null>>({});

  const scrollPickerFieldIntoView = useCallback(
    (key: string) => {
      if (Platform.OS !== 'ios') return;
      const node = fieldRefs.current[key];
      if (!node || !scrollRef.current) return;
      node.measureInWindow((_x, y, _w, h) => {
        const windowH = Dimensions.get('window').height;
        const safeBottom = windowH - insets.bottom - 28;
        const viewBottom = y + h;
        let delta = viewBottom - safeBottom + 24;
        delta = Math.max(delta, 200);
        if (delta > 6) {
          scrollRef.current?.scrollTo({
            y: Math.max(0, scrollYRef.current + delta),
            animated: !reduceMotion,
          });
        }
      });
    },
    [insets.bottom, reduceMotion]
  );

  useEffect(() => {
    if (Platform.OS !== 'ios' || !showDatePicker) return;
    const id = setTimeout(() => scrollPickerFieldIntoView('startDate'), 200);
    return () => clearTimeout(id);
  }, [showDatePicker, scrollPickerFieldIntoView]);

  const members = selectedHousehold?.members ?? [];

  useEffect(() => {
    if (editingChore) {
      setName(editingChore.name);
      setFrequency(editingChore.frequency);
      setRotationOrder(editingChore.rotationOrder as unknown as HouseholdMember[]);
      setStartDate(fromServerDay(editingChore.startDate));
    }
  }, [editingChore]);

  useEffect(() => {
    if (!editingChore && members.length > 0 && rotationOrder.length === 0) {
      setRotationOrder([...members]);
    }
  }, [editingChore, members]);

  // In turn order, then whoever sits this one out.
  const isInRotation = (id: string) => rotationOrder.some((m) => m._id === id);
  const orderedMembers = [
    ...rotationOrder.flatMap((r) => members.find((m) => m._id === r._id) ?? []),
    ...members.filter((m) => !isInRotation(m._id)),
  ];

  const moveMember = (index: number, direction: 'up' | 'down') => {
    const newOrder = [...rotationOrder];
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= newOrder.length) return;
    [newOrder[index], newOrder[target]] = [newOrder[target], newOrder[index]];
    setRotationOrder(newOrder);
  };

  const toggleMemberInRotation = (member: HouseholdMember) => {
    setRotationOrder((prev) => {
      const index = prev.findIndex((m) => m._id === member._id);
      if (index >= 0) {
        return prev.filter((m) => m._id !== member._id);
      }
      return [...prev, member];
    });
  };

  const canSubmit = name.trim().length > 0 && rotationOrder.length >= 1;

  const handleSave = async () => {
    if (!selectedHousehold) return;
    if (!canSubmit) {
      Alert.alert(t('common.error'), t('chores.enterName'));
      return;
    }

    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const payload = {
        householdId: selectedHousehold._id,
        name: name.trim(),
        rotationOrder: rotationOrder.map((m) => m._id),
        frequency,
        startDate: toServerDay(startDate),
      };

      if (isEditing) {
        await choresApi.updateChore(editingChore._id, {
          name: payload.name,
          rotationOrder: payload.rotationOrder,
          frequency: payload.frequency,
          startDate: payload.startDate,
        });
      } else {
        await choresApi.createChore(payload);
      }
      invalidateCache(`calendar:${selectedHousehold._id}`);
      invalidateCache(`chores:${selectedHousehold._id}`);
      navigation.goBack();
    } catch (e: any) {
      Alert.alert(t('common.error'), e.response?.data?.error || t('alerts.somethingWentWrong'));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleDelete = () => {
    if (!selectedHousehold || !editingChore) return;
    Alert.alert(t('common.delete'), t('chores.deleteChoreConfirm', { name: editingChore.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          setSaving(true);
          try {
            await choresApi.deleteChore(editingChore._id);
            for (const key of ['calendar', 'chores', 'home:dashboard']) invalidateCache(`${key}:${selectedHousehold._id}`);
            navigation.goBack();
          } catch (e: any) {
            Alert.alert(t('common.error'), e.response?.data?.error || t('alerts.somethingWentWrong'));
          } finally {
            setSaving(false);
          }
        },
      },
    ]);
  };

  if (!selectedHousehold) return null;

  const iosPickerOpen = Platform.OS === 'ios' && showDatePicker;
  const scrollBottomPad = iosPickerOpen ? 340 : spacing.xxl;

  return (
    <SanctuaryScreenShell edges={Platform.OS === 'android' ? ['top'] : []} innerStyle={styles.container}>
      <FormScreen>
        <FormHeader title={isEditing ? t('chores.editChore') : t('chores.addChore')}
          onCancel={() => navigation.goBack()} />
        <ScrollView
          ref={scrollRef} style={styles.scrollView}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: scrollBottomPad }]}
          contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          onScroll={(e) => { scrollYRef.current = e.nativeEvent.contentOffset.y; }} scrollEventThrottle={16}
        >
          <TouchableWithoutFeedback
            onPress={Keyboard.dismiss}
            accessible={false}
            accessibilityRole="button"
            accessibilityLabel={t('common.dismissKeyboard')}
          >
            <View>
              <NameField label={t('chores.choreName')} value={name} maxLength={TEXT_LIMITS.choreName} onChangeText={setName}
                placeholder={t('chores.choreNamePlaceholder')} autoCapitalize="sentences" returnKeyType="done" autoFocus={!isEditing} />
              <ChipRow options={(['weekly', 'biweekly'] as const).map(value => ({ value, label: t(`chores.${value}`) }))}
                selected={frequency} onSelect={(value) => { Keyboard.dismiss(); setFrequency(value); }} inset={spacing.xl} />

              <AppText style={styles.label} accessibilityRole="header">{t('chores.rotationOrder')}</AppText>
              <AppText style={styles.hint}>{t('chores.rotationMembersHint')}</AppText>
              <AppText style={styles.hint}>{t('chores.rotationOrderHint')}</AppText>
              <View>
                {members.length === 0 ? <AppText style={styles.mutedText}>{t('chores.addMembersFirst')}</AppText> : orderedMembers.map((member) => {
                  const orderIndex = rotationOrder.findIndex((m) => m._id === member._id);
                  const isIncluded = orderIndex >= 0;
                  return (
                    <View key={member._id} style={styles.orderRow}>
                      <CheckCircle checked={isIncluded} label={member.name} onPress={() => { Keyboard.dismiss(); toggleMemberInRotation(member); }} />
                      {isIncluded ? <AppText style={styles.orderNumber}>{orderIndex + 1}.</AppText> : null}
                      <AppText style={[styles.orderName, !isIncluded && styles.orderNameMuted]}>{member.name}</AppText>
                      {isIncluded ? (
                        <View style={styles.orderActions}>
                          <TouchableOpacity
                            onPress={() => moveMember(orderIndex, 'up')}
                            disabled={orderIndex === 0}
                            style={styles.orderBtn}
                            accessibilityRole="button"
                            accessibilityLabel={`${t('chores.rotationOrder')}: ${member.name}, ${orderIndex + 1} → ${orderIndex}`}
                            accessibilityState={{ disabled: orderIndex === 0 }}
                          >
                            <Icon name="chevron-up" size={22} color={orderIndex === 0 ? colors.textTertiary : colors.primary} />
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => moveMember(orderIndex, 'down')}
                            disabled={orderIndex === rotationOrder.length - 1}
                            style={styles.orderBtn}
                            accessibilityRole="button"
                            accessibilityLabel={`${t('chores.rotationOrder')}: ${member.name}, ${orderIndex + 1} → ${orderIndex + 2}`}
                            accessibilityState={{ disabled: orderIndex === rotationOrder.length - 1 }}
                          >
                            <Icon
                              name="chevron-down"
                              size={22}
                              color={orderIndex === rotationOrder.length - 1 ? colors.textTertiary : colors.primary}
                            />
                          </TouchableOpacity>
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>

              <View ref={(r) => { fieldRefs.current.startDate = r; }}>
                <View accessible accessibilityRole="button" accessibilityState={{ expanded: showDatePicker }}
                  accessibilityLabel={`${t('chores.startDate')}, ${format(startDate, shortDatePattern(dateFnsLocale, { weekday: true, year: true }), { locale: dateFnsLocale })}`}
                  onAccessibilityTap={() => setShowDatePicker((prev) => !prev)}>
                  <FormRow label={t('chores.startDate')}
                    value={format(startDate, shortDatePattern(dateFnsLocale, { weekday: true, year: true }), { locale: dateFnsLocale })}
                    onPress={() => setShowDatePicker((prev) => !prev)} />
                </View>
                <AppText style={[styles.hint, { marginTop: spacing.sm }]}>{t('chores.startDateHint')}</AppText>
                <View>
                  {showDatePicker ? (
                    <DateTimePicker
                      value={startDate}
                      mode="date"
                      display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                      themeVariant={theme}
                      onChange={(_, date) => { setShowDatePicker(Platform.OS === 'ios'); if (date) setStartDate(date); }}
                    />
                  ) : null}
                  {Platform.OS === 'ios' && showDatePicker ? (
                    <TouchableOpacity style={styles.datePickerButton} onPress={() => setShowDatePicker(false)} accessibilityRole="button">
                      <AppText style={styles.datePickerButtonText}>{t('common.done')}</AppText>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>


            </View>
          </TouchableWithoutFeedback>
        </ScrollView>
        <FormFooter title={isEditing ? t('common.save') : t('chores.addChore')}
          onPress={() => { Keyboard.dismiss(); handleSave(); }} disabled={!canSubmit || saving} loading={saving}>
          {isEditing ? (
            <TouchableOpacity accessibilityRole="button" disabled={saving} onPress={handleDelete} style={styles.deleteButton}>
              <AppText style={styles.deleteText}>{t('common.delete')}</AppText>
            </TouchableOpacity>
          ) : null}
        </FormFooter>
      </FormScreen>
    </SanctuaryScreenShell>
  );
};

const createStyles = (colors: ReturnType<typeof useThemeColors>) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas },
  scrollView: { flex: 1 },
  scrollContent: { paddingBottom: spacing.xxl },
  deleteButton: { minHeight: 44, marginTop: spacing.xs, alignItems: 'center', justifyContent: 'center' },
  deleteText: { fontSize: 17, color: colors.danger },
  label: {
    fontSize: 20,
    fontWeight: fontWeights.bold,
    color: colors.text,
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
    marginHorizontal: spacing.xl
  },
  hint: {
    fontSize: 14,
    color: colors.textSecondary,
    marginBottom: spacing.sm,
    marginHorizontal: spacing.xl
  },
  orderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
    paddingVertical: spacing.xs,
    marginHorizontal: spacing.xl,
    gap: 14
  },
  orderNumber: {
    fontSize: 17,
    color: colors.textSecondary
  },
  orderName: {
    flex: 1,
    minWidth: 0,
    fontSize: 17,
    color: colors.text
  },
  orderNameMuted: { color: colors.textSecondary },
  orderActions: { flexDirection: 'row', flexShrink: 0 },
  orderBtn: {
    width: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center'
  },
  datePickerButton: {
    minHeight: 44,
    padding: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center'
  },
  datePickerButtonText: {
    color: colors.primary,
    fontSize: 17,
    fontWeight: fontWeights.semibold
  },
  mutedText: {
    fontSize: 14,
    color: colors.textSecondary,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md
  },
});
