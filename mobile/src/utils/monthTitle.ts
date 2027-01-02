import { format, isThisYear, type Locale } from 'date-fns';

/** "December"; with the year once it is not this one. Spanish and French months are lowercase in date-fns. */
export const monthTitle = (date: Date, locale: Locale) => {
  const text = format(date, isThisYear(date) ? 'LLLL' : 'LLLL yyyy', { locale });
  return text.charAt(0).toUpperCase() + text.slice(1);
};
