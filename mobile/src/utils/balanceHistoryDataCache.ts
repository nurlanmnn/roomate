import { expensesApi, Expense } from '../api/expensesApi';
import { fetchAll } from './fetchAll';

/** Same shape as ExpensesScreen’s full snapshot so both share `expenses:${id}:full`. */
export type ExpensesFullSnapshot = {
  expenses: Expense[];
  total: number;
  balances: import('../api/expensesApi').PairwiseBalance[];
  mode: true;
};

export const expensesFullCacheKey = (householdId: string) => `expenses:${householdId}:full`;

export async function fetchExpensesFullSnapshot(householdId: string): Promise<ExpensesFullSnapshot> {
  const [expenses, balancesData] = await Promise.all([
    fetchAll<Expense>((page) => expensesApi.getExpenses(householdId, page)),
    expensesApi.getBalances(householdId),
  ]);
  return {
    expenses,
    total: expenses.length,
    balances: balancesData,
    mode: true,
  };
}
