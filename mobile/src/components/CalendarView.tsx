import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, ScrollView, PanResponder, useWindowDimensions, type AccessibilityActionEvent } from 'react-native';
import { Icon } from './ui/Icon';
import {
  format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, addDays,
  addMonths, subMonths, isSameMonth, isSameDay, isToday, parseISO,
} from 'date-fns';
import { AppText } from './AppText';
import { display, useThemeColors, fontWeights, spacing } from '../theme';
import { useLanguage } from '../context/LanguageContext';
import { getDateFnsLocale } from '../utils/dateLocales';

interface CalendarViewProps {
  selectedDate: Date;
  onSelectDate: (date: Date) => void;
  eventDates: string[];
  onAddEvent?: (date: Date) => void;
  embedded?: boolean;
  mode?: 'week' | 'month';
  visibleMonth?: Date;
  onChangeMonth?: (date: Date) => void;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  selectedDate, onSelectDate, eventDates, onAddEvent,
  embedded = false, mode = 'month', visibleMonth, onChangeMonth,
}) => {
  const colors = useThemeColors();
  const { width } = useWindowDimensions();
  const { t, language } = useLanguage();
  const dateFnsLocale = useMemo(() => getDateFnsLocale(language), [language]);
  const [localMonth, setLocalMonth] = useState(selectedDate);
  const [gridWidth, setGridWidth] = useState(7 * 44);
  const currentMonth = visibleMonth ?? localMonth;
  const isWeek = mode === 'week';
  const weekPadding = Math.min(spacing.xl, Math.max(0, (width - 7 * 44) / 2));

  useEffect(() => { setLocalMonth(selectedDate); }, [selectedDate]);

  const dateSet = (dates: string[]) => new Set(dates.flatMap((date) => {
    const parsed = parseISO(date);
    return Number.isNaN(parsed.getTime()) ? [] : [format(parsed, 'yyyy-MM-dd')];
  }));
  const eventDatesSet = useMemo(() => dateSet(eventDates), [eventDates]);

  const weekStart = startOfWeek(selectedDate, { weekStartsOn: 1 });
  const days = useMemo(() => {
    const start = startOfWeek(isWeek ? selectedDate : startOfMonth(currentMonth), { weekStartsOn: 1 });
    const end = isWeek ? addDays(start, 6) : endOfWeek(endOfMonth(currentMonth), { weekStartsOn: 1 });
    const result: Date[] = [];
    for (let day = start; day <= end; day = addDays(day, 1)) result.push(day);
    return result;
  }, [isWeek, selectedDate, currentMonth]);

  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));

  const moveWeek = useCallback((direction: number) => {
    onSelectDate(addDays(selectedDate, direction * 7));
  }, [selectedDate, onSelectDate]);
  const panResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => isWeek && Math.abs(gesture.dx) > 20 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
    onPanResponderRelease: (_, gesture) => {
      if (Math.abs(gesture.dx) > 40) moveWeek(gesture.dx < 0 ? 1 : -1);
    },
  }), [isWeek, moveWeek]);

  const changeMonth = (date: Date) => {
    setLocalMonth(date);
    onChangeMonth?.(date);
  };
  const weekActions = [
    { name: 'previousWeek', label: `${t('common.back')}, ${format(addDays(weekStart, -7), 'PP', { locale: dateFnsLocale })}` },
    { name: 'nextWeek', label: `${t('common.next')}, ${format(addDays(weekStart, 7), 'PP', { locale: dateFnsLocale })}` },
  ];
  const handleWeekAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === 'previousWeek') moveWeek(-1);
    if (event.nativeEvent.actionName === 'nextWeek') moveWeek(1);
  };

  return (
    <View style={[styles.container, isWeek && { paddingHorizontal: weekPadding }, !embedded && styles.standalone]}>
      {!isWeek ? (
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.navButton}
            onPress={() => changeMonth(subMonths(currentMonth, 1))}
            accessibilityRole="button"
            accessibilityLabel={format(subMonths(currentMonth, 1), 'LLLL yyyy', { locale: dateFnsLocale })}
          >
            <Icon name="chevron-left" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
          <AppText style={[styles.monthTitle, { color: colors.text }]}>
            {format(currentMonth, 'LLLL yyyy', { locale: dateFnsLocale })}
          </AppText>
          <TouchableOpacity
            style={styles.navButton}
            onPress={() => changeMonth(addMonths(currentMonth, 1))}
            accessibilityRole="button"
            accessibilityLabel={format(addMonths(currentMonth, 1), 'LLLL yyyy', { locale: dateFnsLocale })}
          >
            <Icon name="chevron-right" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      ) : null}
      <View
        onLayout={(event) => setGridWidth(Math.max(7 * 44, event.nativeEvent.layout.width))}
        {...(isWeek ? panResponder.panHandlers : {})}
        accessibilityActions={isWeek ? weekActions : undefined}
        onAccessibilityAction={isWeek ? handleWeekAction : undefined}
      >
        <ScrollView horizontal scrollEnabled={!isWeek} showsHorizontalScrollIndicator={false}>
          <View style={{ width: gridWidth }}>
            {!isWeek ? (
              <View style={styles.weekDays}>
                {days.slice(0, 7).map((day) => (
                  <AppText key={day.toISOString()} style={[styles.weekday, styles.column, { color: colors.textSecondary }]} numberOfLines={1} adjustsFontSizeToFit>
                    {format(day, 'EEE', { locale: dateFnsLocale })}
                  </AppText>
                ))}
              </View>
            ) : null}
            {weeks.map((week) => (
            <View key={week[0].toISOString()} style={styles.week}>
              {week.map((day) => {
                const key = format(day, 'yyyy-MM-dd');
                const selected = isSameDay(day, selectedDate);
                const today = isToday(day);
                const hasEvent = eventDatesSet.has(key);
                return (
                  <TouchableOpacity
                    key={key}
                    style={[styles.column, styles.dayButton]}
                    onPress={() => onSelectDate(day)}
                    onLongPress={() => onAddEvent?.(day)}
                    delayLongPress={300}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={[
                      format(day, 'PPPP', { locale: dateFnsLocale }),
                      today ? t('calendar.today') : '',
                      hasEvent ? t('home.events') : '',
                    ].filter(Boolean).join(', ')}
                    accessibilityHint={onAddEvent ? t('calendar.longPressToAdd') : undefined}
                    accessibilityActions={[
                      ...(isWeek ? weekActions : []),
                      ...(onAddEvent ? [{ name: 'longpress', label: t('calendar.addEvent') }] : []),
                    ]}
                    onAccessibilityAction={(event) => {
                      if (event.nativeEvent.actionName === 'longpress') onAddEvent?.(day);
                      else if (isWeek) handleWeekAction(event);
                    }}
                  >
                    {isWeek ? (
                      <AppText style={[styles.weekday, { color: colors.textSecondary }]} numberOfLines={1} adjustsFontSizeToFit>
                        {format(day, 'EEE', { locale: dateFnsLocale })}
                      </AppText>
                    ) : null}
                    <View style={[styles.dayCircle, selected && { backgroundColor: colors.primary }]}>
                      <AppText
                        maxFontSizeMultiplier={1.3}
                        style={[styles.dayText, {
                          color: selected ? colors.onPrimary : today ? colors.primary : !isWeek && !isSameMonth(day, currentMonth) ? colors.textSecondary : colors.text,
                          fontWeight: selected || today ? fontWeights.bold : fontWeights.regular,
                        }]}
                      >
                        {format(day, 'd')}
                      </AppText>
                    </View>
                    <View style={styles.dotsRow}>
                      {hasEvent ? <View style={[styles.dot, { backgroundColor: colors.primary }]} /> : null}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
            ))}
          </View>
        </ScrollView>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { paddingHorizontal: spacing.xl, paddingVertical: spacing.xs },
  standalone: { marginBottom: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.xs },
  monthTitle: { flex: 1, textAlign: 'center', fontSize: 20, ...display.bold },
  navButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  weekDays: { flexDirection: 'row', marginBottom: spacing.xxs },
  weekday: { fontSize: 13, textAlign: 'center', width: '100%', paddingHorizontal: 1 },
  // A row per week: seven rounded widths in one wrapping grid pushed Sunday to the next line on narrow phones.
  column: { flex: 1, minWidth: 0 },
  week: { flexDirection: 'row' },
  dayButton: { minHeight: 52, alignItems: 'center', justifyContent: 'center', paddingVertical: 2 },
  dayCircle: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontSize: 18 },
  dotsRow: { flexDirection: 'row', gap: 3, height: 8, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 5, height: 5, borderRadius: 3 },
});
