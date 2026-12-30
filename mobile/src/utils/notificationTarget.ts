type Target = {
  householdId?: string;
  tab: 'Home' | 'Expenses' | 'Calendar';
  /** Opened on top of the tab. */
  page?: { name: string; params?: Record<string, unknown> };
};

const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined);

/** Where a tapped notification leads. `type` values come from the server's notificationService. */
export const notificationTarget = (data: Record<string, unknown> | null | undefined): Target => {
  const householdId = text(data?.householdId);
  const otherUserId = text(data?.otherUserId);
  switch (data?.type) {
    case 'expense_added':
      return { householdId, tab: 'Expenses' };
    case 'settlement_added':
    case 'debt_reminder':
      return { householdId, tab: 'Expenses', page: otherUserId ? { name: 'Person', params: { userId: otherUserId } } : undefined };
    case 'event_added':
    case 'event_updated':
    case 'event_reminder':
      return { householdId, tab: 'Calendar' };
    case 'chore_turn':
      return { householdId, tab: 'Calendar', page: { name: 'ChoreRotation' } };
    default:
      return { householdId, tab: 'Home' };
  }
};
