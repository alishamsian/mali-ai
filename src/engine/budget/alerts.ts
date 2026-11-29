import { currentMonthWindow, financialMonthStart, transactionsInPeriod, type FinancialMonthSettings } from '../insights/monthPeriod';
import type { Budget, BudgetCategory, CategoryId, Transaction } from '../../types/finance';
import { categoryTotals } from '../insights/analytics';
import { currentMonthlyBudget } from '../insights/safeToSpend';

export const BUDGET_WARN_RATIO = 0.8;

export interface BudgetAlert {
  categoryId: CategoryId;
  usedRial: number;
  limitRial: number;
  ratio: number;
}

/** Start of the current financial month (the user's start day); calendar month without settings. */
export function monthStartMs(
  now = new Date(),
  settings: FinancialMonthSettings = {},
): number {
  return financialMonthStart({ settings }, now).getTime();
}

export function budgetAlerts(
  input: {
    transactions: Transaction[];
    budgetCategories: BudgetCategory[];
    budgets?: Budget[];
    settings: { budgetAlertsEnabled: boolean } & FinancialMonthSettings;
  },
  now = new Date(),
): BudgetAlert[] {
  if (!input.settings.budgetAlertsEnabled) {
    return [];
  }
  const { start, end } = currentMonthWindow(input.settings, now);
  const spent = categoryTotals(transactionsInPeriod(input.transactions, start, end, now));
  const budget = input.budgets ? currentMonthlyBudget({ budgets: input.budgets }) : undefined;
  return input.budgetCategories
    .filter(c => c.limitRial > 0 && (!input.budgets || c.budgetId === budget?.id))
    .map(c => {
      const usedRial = spent[c.categoryId] ?? 0;
      return {
        categoryId: c.categoryId,
        usedRial,
        limitRial: c.limitRial,
        ratio: usedRial / c.limitRial,
      };
    })
    .filter(row => row.ratio >= BUDGET_WARN_RATIO)
    .sort((a, b) => b.ratio - a.ratio);
}
