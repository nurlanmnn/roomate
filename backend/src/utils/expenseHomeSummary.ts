import mongoose from 'mongoose';
import { Expense } from '../models/Expense';
import type { CategorySpending, ExpenseInsights } from './expenseInsights';
import { buildInsightsFromAggregates } from './expenseInsights';
import { localDates } from './localDates';

function normalizeCategory(raw: string | null | undefined): string {
  const s = (raw ?? '').trim();
  return s.length > 0 ? s : 'Uncategorized';
}

function rowsToCategorySpending(
  rows: { _id: unknown; amount: number; count?: number }[]
): CategorySpending[] {
  const mapped = rows.map((r) => ({
    category: normalizeCategory(typeof r._id === 'string' ? r._id : r._id == null ? null : String(r._id)),
    amount: r.amount,
    count: r.count ?? 0,
  }));
  const totalAmount = mapped.reduce((s, r) => s + r.amount, 0);
  return mapped
    .map((r) => ({
      category: r.category,
      amount: r.amount,
      percentage: totalAmount > 0 ? (r.amount / totalAmount) * 100 : 0,
      count: r.count,
    }))
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));
}

export interface HomeExpenseSummary {
  expenseCount: number;
  calendarMonthTotal: number;
  /** Who paid how much of it, largest first. */
  calendarMonthPaid: { userId: string; amount: number }[];
  categoryTotals: {
    week: CategorySpending[];
    month: CategorySpending[];
    year: CategorySpending[];
    all: CategorySpending[];
  };
  insights: ExpenseInsights;
}

/**
 * Single aggregation pass for dashboard: counts, calendar-month total, category breakdowns, insights.
 */
export async function computeHomeExpenseSummary(
  householdId: string,
  timeZone: unknown
): Promise<HomeExpenseSummary> {
  const oid = new mongoose.Types.ObjectId(householdId);
  const { day, month, sixMonths } = localDates(new Date(), timeZone);
  const d7 = day(-7);
  const d30 = day(-30);
  const d365 = day(-365);
  const monthStart = month(0);
  const nextMonthStart = month(1);
  // Expenses can be dated ahead, and older apps don't say which time zone they are in.
  const tomorrowEnd = day(2);
  const sixMonthsAgo = sixMonths[0].start;

  const [facet] = await Expense.aggregate([
    { $match: { householdId: oid } },
    {
      $facet: {
        expenseCount: [{ $count: 'n' }],
        calendarMonthPaid: [
          { $match: { date: { $gte: monthStart, $lt: nextMonthStart } } },
          { $group: { _id: '$paidBy', amount: { $sum: '$totalAmount' } } },
          { $sort: { amount: -1, _id: 1 } },
        ],
        week: [
          { $match: { date: { $gte: d7, $lt: tomorrowEnd } } },
          { $group: { _id: '$category', amount: { $sum: '$totalAmount' }, count: { $sum: 1 } } },
        ],
        month: [
          { $match: { date: { $gte: d30, $lt: tomorrowEnd } } },
          { $group: { _id: '$category', amount: { $sum: '$totalAmount' }, count: { $sum: 1 } } },
        ],
        year: [
          { $match: { date: { $gte: d365, $lt: tomorrowEnd } } },
          { $group: { _id: '$category', amount: { $sum: '$totalAmount' }, count: { $sum: 1 } } },
        ],
        all: [
          { $group: { _id: '$category', amount: { $sum: '$totalAmount' }, count: { $sum: 1 } } },
        ],
        sixMonthByMonth: [
          { $match: { date: { $gte: sixMonthsAgo, $lt: nextMonthStart } } },
          {
            $bucket: {
              groupBy: '$date',
              boundaries: [...sixMonths.map((month) => month.start), nextMonthStart],
              output: { amount: { $sum: '$totalAmount' } },
            },
          },
        ],
        sixMonthByCategory: [
          { $match: { date: { $gte: sixMonthsAgo, $lt: nextMonthStart } } },
          { $group: { _id: '$category', amount: { $sum: '$totalAmount' }, count: { $sum: 1 } } },
        ],
      },
    },
  ]);

  const expenseCount = facet?.expenseCount?.[0]?.n ?? 0;
  const calendarMonthPaid: HomeExpenseSummary['calendarMonthPaid'] = (facet?.calendarMonthPaid ?? [])
    .map((row: { _id: unknown; amount: number }) => ({ userId: String(row._id), amount: row.amount }));
  const calendarMonthTotal = calendarMonthPaid.reduce((sum, row) => sum + row.amount, 0);

  const categoryTotals = {
    week: rowsToCategorySpending(facet?.week ?? []),
    month: rowsToCategorySpending(facet?.month ?? []),
    year: rowsToCategorySpending(facet?.year ?? []),
    all: rowsToCategorySpending(facet?.all ?? []),
  };

  const monthAmountMap = new Map<number, number>();
  for (const row of facet?.sixMonthByMonth ?? []) {
    monthAmountMap.set(row._id.getTime(), row.amount);
  }

  const monthlyTrend = sixMonths.map(({ key, start }) => ({
    month: key, amount: monthAmountMap.get(start.getTime()) || 0,
  }));

  const byCategorySixMonth = rowsToCategorySpending(facet?.sixMonthByCategory ?? []);
  const totalSpent = byCategorySixMonth.reduce((s, c) => s + c.amount, 0);

  const insights = buildInsightsFromAggregates({
    byCategory: byCategorySixMonth,
    monthlyTrend,
    totalSpent,
  });

  return {
    expenseCount,
    calendarMonthTotal,
    calendarMonthPaid,
    categoryTotals,
    insights,
  };
}
