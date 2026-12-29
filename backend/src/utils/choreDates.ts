/**
 * Chore periods are calendar days, not moments in time. They are stored as midnight UTC of the
 * day and all maths happens in UTC, so the server's own timezone never matters.
 */
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * The calendar day a client means. Current apps send midnight UTC of the day; older ones send the
 * phone's local midnight, which is less than half a day away, so the nearest UTC midnight is it.
 */
export const calendarDay = (sent: Date): Date =>
  new Date(Math.round(sent.getTime() / MS_PER_DAY) * MS_PER_DAY);

/** Today on the server (UTC), for callers that don't say which day it is for them. */
export const serverToday = (): Date => new Date(Math.floor(Date.now() / MS_PER_DAY) * MS_PER_DAY);

/** Monday of the week containing `day`. */
export function rotationAnchor(day: Date): Date {
  const midnight = Math.floor(day.getTime() / MS_PER_DAY) * MS_PER_DAY;
  return new Date(midnight - ((new Date(midnight).getUTCDay() + 6) % 7) * MS_PER_DAY);
}

/** Zero-based rotation period containing `day`; days before the start count as the first period. */
export function periodIndexFor(chore: { startDate: Date; frequency: string }, day: Date): number {
  const periodDays = chore.frequency === 'biweekly' ? 14 : 7;
  const elapsed = (day.getTime() - rotationAnchor(new Date(chore.startDate)).getTime()) / MS_PER_DAY;
  return Math.max(0, Math.floor(elapsed / periodDays));
}

export function periodStartFor(chore: { startDate: Date; frequency: string }, day: Date): Date {
  const periodDays = chore.frequency === 'biweekly' ? 14 : 7;
  return new Date(
    rotationAnchor(new Date(chore.startDate)).getTime() + periodIndexFor(chore, day) * periodDays * MS_PER_DAY
  );
}
