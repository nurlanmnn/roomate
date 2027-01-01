import mongoose from 'mongoose';
import { Expense } from '../models/Expense';
import type { CategorySpending, ExpenseInsights } from './expenseInsights';
import { buildInsightsFromAggregates } from './expenseInsights';
import { localDates } from './localDates';

function normalizeCategory(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return s.length > 0 ? s : 'other';
}

interface CategoryRow {
  _id: unknown;
  amount: number;
  count: number;
}

interface MonthRow {
  _id: Date;
  amount: number;
}

/**
 * Compute the same 6-month spending insights as `calculateExpenseInsights` but
 * via aggregation, so we don't hydrate every expense document into Node just to
 * sum it. Matches the dashboard insights pattern in `expenseHomeSummary`.
 */
export async function computeExpenseInsights(
  householdId: string | mongoose.Types.ObjectId,
  timeZone: unknown
): Promise<ExpenseInsights> {
  const oid =
    typeof householdId === 'string' ? new mongoose.Types.ObjectId(householdId) : householdId;
  const { month, sixMonths } = localDates(new Date(), timeZone);
  const nextMonthStart = month(1);

  const [facet] = await Expense.aggregate([
    { $match: { householdId: oid, date: { $gte: sixMonths[0].start, $lt: nextMonthStart } } },
    {
      $facet: {
        byCategory: [
          { $group: { _id: '$category', amount: { $sum: '$totalAmount' }, count: { $sum: 1 } } },
        ],
        byMonth: [
          {
            $bucket: {
              groupBy: '$date',
              boundaries: [...sixMonths.map((month) => month.start), nextMonthStart],
              output: { amount: { $sum: '$totalAmount' } },
            },
          },
        ],
      },
    },
  ]);

  const categoryRows: CategoryRow[] = facet?.byCategory ?? [];
  const totalAmount = categoryRows.reduce((s, r) => s + r.amount, 0);
  const byCategory: CategorySpending[] = categoryRows
    .map((r) => ({
      category: normalizeCategory(r._id),
      amount: r.amount,
      percentage: totalAmount > 0 ? (r.amount / totalAmount) * 100 : 0,
      count: r.count ?? 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const monthAmountMap = new Map<number, number>();
  for (const row of (facet?.byMonth ?? []) as MonthRow[]) {
    monthAmountMap.set(row._id.getTime(), row.amount);
  }

  const monthlyTrend = sixMonths.map(({ key, start }) => ({
    month: key, amount: monthAmountMap.get(start.getTime()) || 0,
  }));

  return buildInsightsFromAggregates({ byCategory, monthlyTrend, totalSpent: totalAmount });
}
