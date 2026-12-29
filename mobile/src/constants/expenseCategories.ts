import { IconName } from '../components/ui/Icon';

export interface ExpenseCategory {
  id: string;
  name: string;
  icon: IconName;
  color: string;
}

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  { id: 'groceries', name: 'Groceries', icon: 'basket', color: '#22C55E' },
  { id: 'utilities', name: 'Utilities', icon: 'bolt', color: '#3B82F6' },
  { id: 'rent', name: 'Rent', icon: 'home', color: '#8B5CF6' },
  { id: 'food', name: 'Food & Dining', icon: 'fork', color: '#F59E0B' },
  { id: 'transportation', name: 'Transportation', icon: 'car', color: '#6366F1' },
  { id: 'entertainment', name: 'Entertainment', icon: 'film', color: '#EC4899' },
  { id: 'shopping', name: 'Shopping', icon: 'bag', color: '#14B8A6' },
  { id: 'healthcare', name: 'Healthcare', icon: 'health', color: '#EF4444' },
  { id: 'education', name: 'Education', icon: 'book', color: '#06B6D4' },
  { id: 'subscriptions', name: 'Subscriptions', icon: 'card', color: '#F97316' },
  { id: 'bills', name: 'Bills', icon: 'document', color: '#84CC16' },
  { id: 'other', name: 'Other', icon: 'circle', color: '#64748B' },
];

export const getCategoryById = (id: string): ExpenseCategory | undefined => {
  return EXPENSE_CATEGORIES.find(cat => cat.id === id);
};

export const getCategoryByName = (name: string): ExpenseCategory | undefined => {
  return EXPENSE_CATEGORIES.find(cat => 
    cat.name.toLowerCase() === name.toLowerCase()
  );
};

/** Resolved label for UI using `categories.<id>` in locale files. */
export const getExpenseCategoryLabel = (
  t: (scope: string, options?: object) => string,
  categoryRaw: string | undefined | null
): string => {
  if (!categoryRaw) return '';
  const resolved = getCategoryById(categoryRaw) ?? getCategoryByName(categoryRaw);
  const id = resolved?.id ?? categoryRaw.toLowerCase().trim().replace(/\s+/g, '');
  return t(`categories.${id}`);
};

