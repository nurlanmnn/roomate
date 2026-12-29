import { getCurrencyOption } from '../constants/currencies';

/**
 * Formatters are keyed by `${currency}|${variant}`. `Intl.NumberFormat`
 * construction on Hermes is non-trivial, so we avoid rebuilding it for the
 * common case of long expense lists re-rendering.
 */
type FormatterVariant = 'standard' | 'compact';
const formatterCache = new Map<string, Intl.NumberFormat>();

let currencyLocale: string | undefined;

/**
 * Money follows the app's language and the phone's region. The runtime's own default is not
 * enough: the bundle only declares English, so a French phone reports `en-FR` and prints
 * "€99,33" instead of "99,33 €".
 */
export const setCurrencyLanguage = (language: string): void => {
  let next: string = language;
  try {
    const region = new Intl.NumberFormat().resolvedOptions().locale.match(/-([A-Z]{2}|\d{3})\b/)?.[1];
    if (region) next = `${language}-${region}`;
  } catch {
    /* keep the bare language */
  }
  if (next === currencyLocale) return;
  currencyLocale = next;
  formatterCache.clear();
};

const getFormatter = (
  currency: string,
  variant: FormatterVariant
): Intl.NumberFormat | null => {
  const key = `${currency}|${variant}`;
  const cached = formatterCache.get(key);
  if (cached) return cached;
  try {
    const options: Intl.NumberFormatOptions = {
      style: 'currency',
      currency,
    };
    if (variant === 'compact') {
      (options as any).notation = 'compact';
      options.maximumFractionDigits = 1;
    }
    const fmt = new Intl.NumberFormat(currencyLocale, options);
    formatterCache.set(key, fmt);
    return fmt;
  } catch {
    return null;
  }
};

const normalizeCurrency = (currency?: string | null): string => {
  if (!currency) return 'USD';
  const upper = currency.toUpperCase();
  return upper.length === 3 ? upper : 'USD';
};

export const formatCurrency = (amount: number, currency?: string | null): string => {
  const code = normalizeCurrency(currency);
  const fmt = getFormatter(code, 'standard');
  if (fmt) {
    try {
      return fmt.format(amount);
    } catch {
      /* fall through to manual fallback */
    }
  }
  const symbol = getCurrencyOption(code).symbol;
  return `${amount < 0 ? '-' : ''}${symbol}${Math.abs(amount).toFixed(2)}`;
};

export const formatCompactCurrency = (amount: number, currency?: string | null): string => {
  const code = normalizeCurrency(currency);
  const fmt = getFormatter(code, 'compact');
  if (fmt) {
    try {
      const formatted = fmt.format(amount);
      // Some JS runtimes silently ignore `notation: 'compact'` and return a full
      // currency string. Detect that and fall back to our manual formatter.
      const abs = Math.abs(amount);
      if (abs < 1000 || /[KMB]/i.test(formatted)) {
        return formatted;
      }
    } catch {
      /* fall through */
    }
  }
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  const symbol = getCurrencyOption(code).symbol;
  const fmtNum = (n: number) => n.toFixed(1).replace(/\.0$/, '');
  if (abs >= 1_000_000_000) return `${sign}${symbol}${fmtNum(abs / 1_000_000_000)}B`;
  if (abs >= 1_000_000) return `${sign}${symbol}${fmtNum(abs / 1_000_000)}M`;
  if (abs >= 1_000) return `${sign}${symbol}${fmtNum(abs / 1_000)}K`;
  return `${sign}${symbol}${fmtNum(abs)}`;
};
