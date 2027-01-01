import type { Expense } from '../api/expensesApi';
import type { Settlement } from '../api/settlementsApi';

type Ref = { _id: string; name?: string } | string | null | undefined;
export const idOf = (ref: Ref): string | undefined => (typeof ref === 'string' ? ref : ref?._id);

export type PersonEntry =
  | { kind: 'expense'; id: string; date: string; amount: number; owedToMe: boolean; expense: Expense }
  | { kind: 'payment'; id: string; date: string; amount: number; iPaid: boolean; settlement: Settlement };

/** Everything that moved money between two people, newest first. Mirrors how the server nets a pair. */
export const historyBetween = (me: string, other: string, expenses: Expense[], settlements: Settlement[]): PersonEntry[] => {
  const entries: PersonEntry[] = [];
  for (const expense of expenses) {
    const payer = idOf(expense.paidBy);
    if (payer !== me && payer !== other) continue;
    const owedToMe = payer === me;
    const amount = expense.shares
      .filter((s) => s.userId === (owedToMe ? other : me))
      .reduce((sum, s) => sum + s.amount, 0);
    if (amount >= 0.005) entries.push({ kind: 'expense', id: expense._id, date: expense.date, amount, owedToMe, expense });
  }
  for (const settlement of settlements) {
    const from = idOf(settlement.fromUserId);
    const to = idOf(settlement.toUserId);
    if ((from === me && to === other) || (from === other && to === me)) {
      entries.push({ kind: 'payment', id: settlement._id, date: settlement.date, amount: settlement.amount, iPaid: from === me, settlement });
    }
  }
  return entries.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
};

/** Under `expenses:<household>`, so everything that drops the expenses drops this too. */
export const personHistoryKey = (householdId: string, otherId: string) => `expenses:${householdId}:person:${otherId}`;

const SAVED_ROWS = 50;
const nameOnly = <T,>(ref: T): T =>
  (ref && typeof ref === 'object' ? { _id: (ref as { _id?: string })._id, name: (ref as { name?: string }).name } : ref) as T;

/** The newest rows, small enough to keep on the phone and show while the full list loads. */
export const rowsToSave = (history: PersonEntry[]): PersonEntry[] =>
  history.slice(0, SAVED_ROWS).map((entry) => (entry.kind === 'expense'
    ? {
        ...entry,
        expense: {
          ...entry.expense,
          createdBy: nameOnly(entry.expense.createdBy),
          paidBy: nameOnly(entry.expense.paidBy),
          participants: entry.expense.participants.map(nameOnly),
        },
      }
    : {
        ...entry,
        settlement: { ...entry.settlement, fromUserId: nameOnly(entry.settlement.fromUserId), toUserId: nameOnly(entry.settlement.toUserId) },
      }));
