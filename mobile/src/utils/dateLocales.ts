import type { Locale } from 'date-fns';
import { de, enUS, es, fr, tr } from 'date-fns/locale';
import type { LanguageCode } from '../locales';

export function getDateFnsLocale(code: LanguageCode): Locale {
  switch (code) {
    case 'es':
      return es;
    case 'fr':
      return fr;
    case 'de':
      return de;
    case 'tr':
      return tr;
    default:
      return enUS;
  }
}

/** BCP 47 tag for `Intl` and `toLocaleDateString`. */
export function toBcp47Locale(code: LanguageCode): string {
  switch (code) {
    case 'en':
      return 'en-US';
    case 'es':
      return 'es';
    case 'fr':
      return 'fr';
    case 'de':
      return 'de';
    case 'tr':
      return 'tr';
    default:
      return 'en-US';
  }
}

/** date-fns pattern for a short date in the order each language uses: "Dec 28", "28. Dez.", "28 déc.". */
export function shortDatePattern(locale: Locale, parts: { year?: boolean; weekday?: boolean } = {}): string {
  const code = locale.code.slice(0, 2);
  const year = parts.year ? ' yyyy' : '';
  if (code === 'en') return `${parts.weekday ? 'EEEE, ' : ''}MMM d${parts.year ? ', yyyy' : ''}`;
  if (code === 'tr') return `d MMM${year}${parts.weekday ? ' EEEE' : ''}`;
  if (code === 'de') return `${parts.weekday ? 'EEEE, ' : ''}d. MMM${year}`;
  return `${parts.weekday ? 'EEEE ' : ''}d MMM${year}`;
}
