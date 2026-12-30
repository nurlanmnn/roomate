import { isPeriodCompleted, periodStartFor, resolveAssigneeForPeriod } from './choreDates';
import { pushTimeZone } from './pushText';

export const latestDeviceTimeZone = (devices: { timeZone: string; updatedAt: Date }[]): string => {
  const latest = devices.reduce<typeof devices[number] | undefined>((a, b) =>
    !a || new Date(b.updatedAt).getTime() > new Date(a.updatedAt).getTime() ? b : a, undefined);
  return pushTimeZone(latest?.timeZone);
};

export const localClock = (now: Date, timeZone: string): { hour: number; day: Date } => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: pushTimeZone(timeZone), year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', hourCycle: 'h23',
  }).formatToParts(now);
  const value = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { hour: value('hour'), day: new Date(Date.UTC(value('year'), value('month') - 1, value('day'))) };
};

export const inLocalHours = (now: Date, timeZone: string, firstHour: number): boolean => {
  const { hour } = localClock(now, timeZone);
  return hour >= firstHour && hour < 20;
};

export const choreReminderPeriod = (
  chore: {
    startDate: Date;
    frequency: string;
    rotationOrder: { toString(): string }[];
    periodOverrides?: { periodStart: Date; assigneeId: { toString(): string } }[];
    completions?: { periodStart: Date }[];
  },
  memberIds: string[], userId: string, now: Date, timeZone: string
): Date | null => {
  if (!inLocalHours(now, timeZone, 9)) return null;
  const { day } = localClock(now, timeZone);
  const periodStart = periodStartFor(chore, day);
  const ageDays = (day.getTime() - periodStart.getTime()) / 86400000;
  if (ageDays < 0 || ageDays > 2 || isPeriodCompleted(chore.completions, periodStart)) return null;
  const rotationOrder = chore.rotationOrder.filter((id) => memberIds.includes(String(id)));
  const assignee = resolveAssigneeForPeriod({ ...chore, rotationOrder }, day, rotationOrder.map((_id) => ({ _id })));
  return assignee?._id.toString() === userId ? periodStart : null;
};
