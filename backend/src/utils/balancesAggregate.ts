import mongoose from 'mongoose';
import { Expense } from '../models/Expense';
import { Settlement } from '../models/Settlement';
import { roundMoney } from './money';

export interface BalanceWithSince {
  fromUserId: string;
  toUserId: string;
  amount: number; // > 0 means from owes to
  sinceDate: string | null;
}

interface Entry {
  amount: number;
  at: Date | null;
}

interface PairRow {
  _id: { from: mongoose.Types.ObjectId; to: mongoose.Types.ObjectId };
  amount: number;
  entries: Entry[];
}

/**
 * When the open part of a debt began. What was paid back clears the oldest charges first, so this
 * is the date of the first charge the payments don't fully cover.
 */
function openSince(charges: Entry[], paidBack: number): string | null {
  const byDate = charges
    .filter((c): c is { amount: number; at: Date } => c.at != null)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  let charged = 0;
  for (const charge of byDate) {
    charged += charge.amount;
    // A single cent is leftover rounding, as in the balance itself.
    if (roundMoney(charged - paidBack) > 0.01) return charge.at.toISOString();
  }
  return null;
}

/**
 * Compute pairwise net balances for a household using aggregation pipelines so
 * we never pull every expense/settlement document (and crucially never the
 * base64 `proofImageUrl` blobs) into Node memory just to sum them.
 *
 * Mirrors the semantics of `computeBalances` + the per-balance `sinceDate`
 * (when the part still owed began, see `openSince`).
 */
export async function computeBalancesWithSince(
  householdId: string | mongoose.Types.ObjectId
): Promise<BalanceWithSince[]> {
  const oid =
    typeof householdId === 'string' ? new mongoose.Types.ObjectId(householdId) : householdId;

  const [debtRows, settlementRows] = await Promise.all([
    Expense.aggregate<PairRow>([
      { $match: { householdId: oid } },
      { $unwind: '$shares' },
      { $match: { $expr: { $ne: ['$shares.userId', '$paidBy'] } } },
      {
        $group: {
          _id: { from: '$shares.userId', to: '$paidBy' },
          amount: { $sum: '$shares.amount' },
          entries: { $push: { amount: '$shares.amount', at: { $ifNull: ['$createdAt', '$date'] } } },
        },
      },
    ]),
    Settlement.aggregate<PairRow>([
      { $match: { householdId: oid } },
      {
        $group: {
          _id: { from: '$fromUserId', to: '$toUserId' },
          amount: { $sum: '$amount' },
          entries: { $push: { amount: '$amount', at: { $ifNull: ['$createdAt', '$date'] } } },
        },
      },
    ]),
  ]);

  // debts[from][to] = net amount `from` owes `to` (after settlements).
  const debts: Record<string, Record<string, number>> = {};
  // charges[from][to] = everything that made `from` owe `to`: shares of what `to` paid for, and
  // money `to` handed over to `from`.
  const charges: Record<string, Record<string, Entry[]>> = {};
  const userIds = new Set<string>();

  const addDebt = (from: string, to: string, amount: number): void => {
    userIds.add(from);
    userIds.add(to);
    debts[from] = debts[from] || {};
    debts[from][to] = (debts[from][to] || 0) + amount;
  };

  const addCharges = (from: string, to: string, entries: Entry[]): void => {
    charges[from] = charges[from] || {};
    charges[from][to] = (charges[from][to] || []).concat(entries);
  };

  for (const row of debtRows) {
    const from = row._id.from.toString();
    const to = row._id.to.toString();
    addDebt(from, to, row.amount);
    addCharges(from, to, row.entries);
  }

  for (const row of settlementRows) {
    const from = row._id.from.toString();
    const to = row._id.to.toString();
    addDebt(from, to, -row.amount);
    addCharges(to, from, row.entries);
  }

  const ids = Array.from(userIds);
  const balances: BalanceWithSince[] = [];

  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i];
      const b = ids[j];
      const debtAtoB = debts[a]?.[b] || 0;
      const debtBtoA = debts[b]?.[a] || 0;
      const net = roundMoney(debtAtoB - debtBtoA);

      // A single cent is leftover rounding from older even splits, not a debt.
      if (Math.abs(net) <= 0.01) continue;

      const fromUserId = net > 0 ? a : b;
      const toUserId = net > 0 ? b : a;
      const paidBack = (charges[toUserId]?.[fromUserId] || []).reduce((sum, c) => sum + c.amount, 0);

      balances.push({
        fromUserId,
        toUserId,
        amount: Math.abs(net),
        sinceDate: openSince(charges[fromUserId]?.[toUserId] || [], paidBack),
      });
    }
  }

  // $group has no fixed order; keep rows from swapping places between refreshes.
  balances.sort((a, b) =>
    b.amount - a.amount ||
    a.fromUserId.localeCompare(b.fromUserId) ||
    a.toUserId.localeCompare(b.toUserId));
  return balances;
}
