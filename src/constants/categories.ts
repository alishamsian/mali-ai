import type { CategoryId } from '../types/finance';

export const CATEGORY_IDS: readonly CategoryId[] = [
  'housing', 'food', 'transport', 'shopping', 'bills', 'health', 'entertainment',
  'education', 'travel', 'clothing', 'subscriptions', 'income', 'transfer', 'fee', 'other',
];

export function isCategoryId(value: unknown): value is CategoryId {
  return typeof value === 'string' && CATEGORY_IDS.includes(value as CategoryId);
}

export const EXPENSE_CATEGORIES: CategoryId[] = [
  'food',
  'shopping',
  'transport',
  'bills',
  'housing',
  'health',
  'entertainment',
  'education',
  'travel',
  'clothing',
  'subscriptions',
  'other',
];

export const BUDGET_SETUP_CATEGORIES: CategoryId[] = [
  'food',
  'transport',
  'shopping',
  'bills',
  'housing',
  'subscriptions',
];
