/** Enough for any currency, still fits on the screen, and stays under the server's own limit. */
const MAX_WHOLE_DIGITS = 9;

/** Keep up to nine digits and one decimal point with at most two places. Accepts the comma key used by many locales. */
export const cleanAmountInput = (text: string): string => {
  const [typed, ...rest] = text.replace(/,/g, '.').replace(/[^0-9.]/g, '').split('.');
  const whole = typed.replace(/^0+(?=\d)/, '').slice(0, MAX_WHOLE_DIGITS);
  return rest.length ? `${whole}.${rest.join('').slice(0, 2)}` : whole;
};

/** Whole numbers only: a pasted 2.5 becomes 2, not 25. */
export const cleanQuantityInput = (text: string): string =>
  text.split(/[.,]/)[0].replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '').slice(0, MAX_WHOLE_DIGITS);

/** Undefined for nothing or zero, which the server refuses. */
export const parseOptionalQuantity = (text: string): number | undefined => {
  const value = parseInt(cleanQuantityInput(text), 10);
  return value > 0 ? value : undefined;
};

export const parseOptionalWeight = (text: string): number | undefined => {
  const value = parseFloat(cleanAmountInput(text));
  return value > 0 ? value : undefined;
};

/** Whole cents of a typed amount; 0 when it isn't a number. */
export const parseCents = (text: string | undefined): number => {
  const value = parseFloat((text ?? '').replace(',', '.'));
  return Number.isFinite(value) ? Math.round((value + Number.EPSILON) * 100) : 0;
};

export const parseAmount = (text: string | undefined): number => parseCents(text) / 100;

/** Parts that always add up to the total; leftover cents go one each to the first people. */
export const splitEvenly = (cents: number, userIds: string[]): { userId: string; amount: number }[] => {
  if (userIds.length === 0) return [];
  const base = Math.floor(cents / userIds.length);
  const leftover = cents - base * userIds.length;
  return userIds.map((userId, i) => ({ userId, amount: (base + (i < leftover ? 1 : 0)) / 100 }));
};
