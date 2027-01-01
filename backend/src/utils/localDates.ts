import { pushTimeZone } from './pushText';

/** The date and time on a clock in `timeZone`, written as if it were UTC. */
const wallClock = (instant: number, format: Intl.DateTimeFormat): number => {
  const parts = format.formatToParts(instant);
  const value = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(value('year'), value('month') - 1, value('day'), value('hour'), value('minute'), value('second'));
};

/**
 * Starts of days and months as the person sees them, whatever the server's own clock says.
 * A missing or unknown time zone counts as UTC.
 */
export const localDates = (now: Date, timeZone: unknown) => {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone: pushTimeZone(timeZone), hourCycle: 'h23',
    year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  });
  const today = new Date(wallClock(now.getTime(), format));
  const midnight = (wall: number): Date => {
    // The second pass settles on the right offset when the clocks change that day.
    let instant = wall;
    for (let pass = 0; pass < 2; pass++) instant = wall - (wallClock(instant, format) - instant);
    return new Date(instant);
  };
  const y = today.getUTCFullYear();
  const m = today.getUTCMonth();
  const d = today.getUTCDate();
  return {
    /** Start of the day `offset` days from today. */
    day: (offset: number) => midnight(Date.UTC(y, m, d + offset)),
    /** Start of the month `offset` months from this one. */
    month: (offset: number) => midnight(Date.UTC(y, m + offset, 1)),
    /** This month and the five before it, oldest first. */
    sixMonths: [-5, -4, -3, -2, -1, 0].map((offset) => ({
      key: new Date(Date.UTC(y, m + offset, 1)).toISOString().slice(0, 7),
      start: midnight(Date.UTC(y, m + offset, 1)),
    })),
  };
};
