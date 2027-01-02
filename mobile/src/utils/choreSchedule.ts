import { enUS } from 'date-fns/locale';
import { shortDatePattern } from './dateLocales';
import { addDays, differenceInCalendarDays, format, startOfDay, startOfWeek } from 'date-fns';
import type { Locale } from 'date-fns';
import type { ChoreCompletion, ChoreRotation, ChoreRotationMember, PeriodOverride } from '../api/choresApi';

/**
 * Chore days travel as midnight UTC of a calendar day. These two convert to and from the same day
 * on this phone, so a Monday stays a Monday in every timezone.
 */
export const fromServerDay = (iso: string): Date => {
  const d = new Date(iso);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
};
export const toServerDay = (day: Date): string =>
  new Date(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate())).toISOString();

const periodDaysOf = (chore: ChoreRotation) => (chore.frequency === 'biweekly' ? 14 : 7);

/** Monday of the week the rotation starts in. */
const anchorOf = (chore: ChoreRotation): Date =>
  startOfWeek(fromServerDay(chore.startDate), { weekStartsOn: 1 });

/** Which rotation period `date` falls in, or null before the rotation starts. */
const periodIndexAt = (chore: ChoreRotation, date: Date): number | null => {
  // Calendar days, not elapsed milliseconds: a clock change makes a day 23 or 25 hours long.
  const days = differenceInCalendarDays(date, anchorOf(chore));
  return days < 0 ? null : Math.floor(days / periodDaysOf(chore));
};

/** First day of the rotation period that contains `date`; null before the rotation starts. */
export const getChorePeriodStart = (chore: ChoreRotation, date: Date): Date | null => {
  const index = periodIndexAt(chore, date);
  return index === null ? null : addDays(anchorOf(chore), index * periodDaysOf(chore));
};

function findCompletionForPeriodStart(
  chore: ChoreRotation,
  periodStart: Date
): ChoreCompletion | null {
  const target = periodStart.getTime();
  return (
    (chore.completions ?? []).find((c) => fromServerDay(c.periodStart).getTime() === target) ?? null
  );
}

export const getChoreCompletionForDate = (
  chore: ChoreRotation,
  date: Date
): ChoreCompletion | null => {
  const periodStart = getChorePeriodStart(chore, date);
  if (!periodStart) return null;
  return findCompletionForPeriodStart(chore, periodStart);
};

/**
 * True when the period containing `date` has a matching completion record.
 * Used to suppress "your turn" UI (dots, selected-day row) once the chore is
 * ticked off, regardless of who in the household actually marked it.
 */
export const isPeriodCompleted = (chore: ChoreRotation, date: Date): boolean =>
  getChoreCompletionForDate(chore, date) !== null;

export const getOverrideForPeriod = (
  chore: ChoreRotation,
  periodStart: Date
): PeriodOverride | null => {
  const target = periodStart.getTime();
  return (
    (chore.periodOverrides ?? []).find((o) => fromServerDay(o.periodStart).getTime() === target) ?? null
  );
};

/**
 * Resolves the rotation assignee for `date`. Returns null when the rotation
 * hasn't started yet on that date — this is important for UI surfaces like
 * the calendar grid, which should NOT paint dates before `startDate` (those
 * days aren't actually assigned to anyone).
 *
 * Note: the backend's `currentAssignee` field separately clamps pre-start
 * lookups to period 0 for the "this week" summary, but we intentionally
 * diverge here so per-day markers only reflect real, scheduled periods.
 */
export const getChoreAssigneeAt = (
  chore: ChoreRotation,
  date: Date
): ChoreRotationMember | null => {
  const order = chore.rotationOrder;
  if (!order || order.length === 0) return null;
  const periodIndex = periodIndexAt(chore, date);
  if (periodIndex === null) return null;
  const defaultAssignee = order[periodIndex % order.length];
  const periodStart = addDays(anchorOf(chore), periodIndex * periodDaysOf(chore));
  const override = getOverrideForPeriod(chore, periodStart);
  if (override) {
    return (
      order.find((m) => m._id === override.assigneeId) ?? {
        _id: override.assigneeId,
        name: '?',
      }
    );
  }

  return defaultAssignee;
};

/**
 * The inclusive start and exclusive end of the rotation period that contains
 * `date`. Returns null when `date` is before the rotation's `startDate`.
 */
export const getChorePeriodBounds = (
  chore: ChoreRotation,
  date: Date
): { start: Date; end: Date } | null => {
  const start = getChorePeriodStart(chore, date);
  return start ? { start, end: addDays(start, periodDaysOf(chore)) } : null;
};

export const isChorePeriodOverdue = (chore: ChoreRotation, date: Date): boolean => {
  const bounds = getChorePeriodBounds(chore, date);
  if (!bounds) return false;
  if (isPeriodCompleted(chore, date)) return false;
  return startOfDay(new Date()).getTime() >= bounds.end.getTime();
};

export const formatChorePeriodRange = (
  start: Date,
  end: Date,
  locale: Locale = enUS
): string => {
  const lastDay = addDays(end, -1);
  const sameMonth = start.getMonth() === lastDay.getMonth();
  const pattern = shortDatePattern(locale);
  if (sameMonth) {
    return locale.code.startsWith('en')
      ? `${format(start, pattern, { locale })} – ${format(lastDay, 'd', { locale })}`
      : `${format(start, pattern.split(' ')[0], { locale })} – ${format(lastDay, pattern, { locale })}`;
  }
  return `${format(start, pattern, { locale })} – ${format(lastDay, pattern, { locale })}`;
};

export const getUpcomingAssignees = (
  chore: ChoreRotation,
  fromDate: Date,
  count: number,
  locale: Locale = enUS
): Array<{ periodStart: Date; label: string; assignee: ChoreRotationMember }> => {
  const results: Array<{ periodStart: Date; label: string; assignee: ChoreRotationMember }> = [];
  let cursor = new Date(fromDate);
  cursor.setHours(0, 0, 0, 0);

  const currentBounds = getChorePeriodBounds(chore, fromDate);
  if (!currentBounds) return [];
  cursor = new Date(currentBounds.end);

  while (results.length < count) {
    const assignee = getChoreAssigneeAt(chore, cursor);
    const bounds = getChorePeriodBounds(chore, cursor);
    if (!assignee || !bounds) break;
    // Non-breaking, so a narrow row never splits the date itself.
    const dateLabel = format(bounds.start, shortDatePattern(locale), { locale }).replace(/ /g, '\u00A0');
    results.push({ periodStart: bounds.start, label: `${assignee.name} (${dateLabel})`, assignee });
    cursor = new Date(bounds.end);
  }
  return results;
};
