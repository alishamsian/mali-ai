import type { FinanceSnapshot } from '../../database/schema/snapshot';
import type { MonthlySnapshot, Transaction } from '../../types/finance';
import { netExpenseRial } from './analytics';
import { transactionsInPeriod, type MonthWindow } from './monthPeriod';

export interface SafeToSpend {
  /** What the month's pool is based on; 'none' means nothing to divide yet. */
  basis: 'budget' | 'income' | 'none';
  capRial: number;
  leftRial: number;
  /** The increase in this month's net spending today ÷ today's cap. */
  ratio: number;
}

/**
 * Even daily allowance for the rest of the financial month:
 * (pool − spent before today) ÷ days left including today.
 * Pool is the monthly budget when one exists, else this month's income.
 */
export function safeToSpendToday(input: {
  monthlyLimitRial: number | null;
  monthIncomeRial: number;
  monthExpenseRial: number;
  spentBeforeTodayRial: number;
  dayOfMonth: number;
  daysInMonth: number;
}): SafeToSpend {
  const { monthlyLimitRial, monthIncomeRial, monthExpenseRial, spentBeforeTodayRial } = input;
  const basis: SafeToSpend['basis'] =
    monthlyLimitRial && monthlyLimitRial > 0 ? 'budget' : monthIncomeRial > 0 ? 'income' : 'none';
  if (basis === 'none') {
    return { basis, capRial: 0, leftRial: 0, ratio: 0 };
  }
  const pool = basis === 'budget' ? (monthlyLimitRial as number) : monthIncomeRial;
  const daysLeft = Math.max(1, input.daysInMonth - input.dayOfMonth + 1);
  const capRial = Math.max(0, Math.round((pool - spentBeforeTodayRial) / daysLeft));
  const addedToday = monthExpenseRial - spentBeforeTodayRial;
  const leftRial = Math.min(capRial - addedToday, pool - monthExpenseRial);
  const ratio = capRial > 0 ? Math.max(0, addedToday) / capRial : addedToday > 0 ? Infinity : 0;
  return { basis, capRial, leftRial, ratio };
}

export function monthlySpendAllowance(
  monthTransactions: Transaction[],
  totals: MonthlySnapshot,
  window: MonthWindow,
  limitRial: number | null,
  now: Date,
): SafeToSpend {
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return safeToSpendToday({
    monthlyLimitRial: limitRial,
    monthIncomeRial: totals.incomeRial,
    monthExpenseRial: totals.expenseRial,
    spentBeforeTodayRial: netExpenseRial(transactionsInPeriod(monthTransactions, window.start, todayStart)),
    dayOfMonth: window.day,
    daysInMonth: window.daysInMonth,
  });
}

export function averageRemainingBudgetRial(remainingRial: number, daysLeft: number): number {
  return Math.max(0, Math.floor(remainingRial / daysLeft));
}

/** Limits are reused monthly until replaced by a newer monthly budget. */
export function currentMonthlyBudget(snapshot: Pick<FinanceSnapshot, 'budgets'>) {
  const monthly = snapshot.budgets
    .filter(b => b.period === 'monthly')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return monthly[0];
}

/** An older budget with only category limits can still be used after restore. */
export function currentMonthlyLimitRial(
  snapshot: Pick<FinanceSnapshot, 'budgets'> & Partial<Pick<FinanceSnapshot, 'budgetCategories'>>,
): number | null {
  const budget = currentMonthlyBudget(snapshot);
  if (!budget) {
    return null;
  }
  if (budget.totalLimitRial > 0) {
    return budget.totalLimitRial;
  }
  const limit = snapshot.budgetCategories?.reduce(
    (sum, category) => category.budgetId === budget.id ? sum + Math.max(0, category.limitRial) : sum,
    0,
  ) ?? 0;
  return limit > 0 ? limit : null;
}
