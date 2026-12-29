/** Money is stored as decimal amounts; compare and split it in whole cents so nothing drifts. */
export const toCents = (amount: number): number => Math.round((amount + Number.EPSILON) * 100);

export const roundMoney = (amount: number): number => toCents(amount) / 100;

/**
 * Split a total evenly so the parts always add up to it exactly. Leftover cents go one each to
 * the first people: 10.00 between three is 3.34, 3.33, 3.33.
 */
export function splitEvenly(total: number, userIds: string[]): { userId: string; amount: number }[] {
  const cents = toCents(total);
  const base = Math.floor(cents / userIds.length);
  const leftover = cents - base * userIds.length;
  return userIds.map((userId, i) => ({ userId, amount: (base + (i < leftover ? 1 : 0)) / 100 }));
}

export type ShareInput = {
  totalAmount: number;
  participants: string[];
  splitMethod: 'even' | 'manual';
  shares: { userId: string; amount: number }[];
};

/**
 * Shares to store for an expense. Even splits are worked out here, whatever the client sent, so
 * older app versions that round each share separately are corrected too.
 */
export function resolveShares(
  data: ShareInput
): { ok: true; shares: { userId: string; amount: number }[] } | { ok: false; error: string } {
  if (new Set(data.participants).size !== data.participants.length) {
    return { ok: false, error: 'Each participant can only be listed once' };
  }
  if (data.splitMethod === 'even') {
    return { ok: true, shares: splitEvenly(data.totalAmount, data.participants) };
  }
  if (data.shares.length !== data.participants.length) {
    return { ok: false, error: 'Number of shares must match number of participants' };
  }
  const shares = data.shares.map((s) => ({ userId: s.userId, amount: roundMoney(s.amount) }));
  if (
    new Set(shares.map((s) => s.userId)).size !== shares.length ||
    shares.some((s) => !data.participants.includes(s.userId))
  ) {
    return { ok: false, error: 'All share userIds must be in participants' };
  }
  if (shares.reduce((sum, s) => sum + toCents(s.amount), 0) !== toCents(data.totalAmount)) {
    return { ok: false, error: 'Share amounts must add up to totalAmount' };
  }
  return { ok: true, shares };
}

/** Amount as shown in push notifications, in the household's own currency. */
export const formatMoney = (amount: number, currency = 'USD'): string =>
  new Intl.NumberFormat('en-US', {
    style: 'currency', currency, currencyDisplay: 'narrowSymbol',
  }).format(amount);
