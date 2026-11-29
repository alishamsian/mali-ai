import type { CategoryId, Transaction } from '../../types/finance';
import type { FinanceSnapshot } from '../../database/schema/snapshot';
import { upcomingDues } from '../obligations/dues';
import { comparableMonthTransactions, currentMonthWindow, transactionsInPeriod, type FinancialMonthSettings, type MonthWindow } from './monthPeriod';
import { categoryTotals, expenseDeltaRial, netExpenseRial } from './analytics';

const DAY_MS = 86_400_000;
/** Days of history behind the long-run daily pace. */
const HISTORY_DAYS = 90;

export interface MonthForecast {
  spentRial: number;
  /** Expected total for the whole month: spent + expected day-to-day + known dues. */
  projectedRial: number;
  /** Low/high band around the day-to-day part. */
  lowRial: number;
  highRial: number;
  /** Open outgoing obligations due before the next financial month, including overdue ones. */
  scheduledRial: number;
  lastMonthRial: number;
  day: number;
  daysInMonth: number;
}

/** A forecast to the toman looks falsely exact; round to 10,000 toman. */
const ROUND_RIAL = 100_000;
const roundForecast = (rial: number) => Math.round(rial / ROUND_RIAL) * ROUND_RIAL;

/**
 * Month-end spend from two paces: this month's so far and the last 90 days'. Early in
 * the month the long-run pace dominates (a single rent payment on day 2 would otherwise
 * project a fortune); by month end this month's pace does.
 */
export function monthForecast(
  transactions: Transaction[],
  now: Date,
  scheduledRial = 0,
  settings: FinancialMonthSettings = {},
): MonthForecast {
  return forecastInWindow(transactions, now, scheduledRial, currentMonthWindow(settings, now));
}

function forecastInWindow(
  transactions: Transaction[],
  now: Date,
  scheduledRial: number,
  meta: MonthWindow,
): MonthForecast {
  const start = meta.start.getTime();
  const end = now.getTime();
  const spentRial = netExpenseRial(transactionsInPeriod(transactions, meta.start, meta.end, now));

  const elapsedDays = Math.max(1, (end - start) / DAY_MS);
  const daysLeft = Math.max(0, Math.min(meta.daysInMonth - elapsedDays, (meta.end.getTime() - end) / DAY_MS));
  const history = transactionsInPeriod(transactions, new Date(end - HISTORY_DAYS * DAY_MS), meta.start)
    .filter(tx => expenseDeltaRial(tx) !== 0);
  const firstInHistory = history.reduce((first, tx) => Math.min(first, Date.parse(tx.transactionDate)), start);
  const historyDays = history.length ? Math.max(1, (start - firstInHistory) / DAY_MS) : 0;
  const monthPace = spentRial / elapsedDays;
  const longPace = historyDays ? netExpenseRial(history) / historyDays : monthPace;
  const weight = Math.min(1, elapsedDays / meta.daysInMonth);
  const pace = monthPace * weight + longPace * (1 - weight);
  const ahead = pace * daysLeft;
  // Wider band when the two paces disagree, narrowing as the month runs out.
  const spread = Math.abs(monthPace - longPace) * daysLeft * 0.5 + ahead * 0.1;

  const projected = (additional: number) => Math.max(spentRial + scheduledRial, roundForecast(spentRial + additional + scheduledRial));
  return {
    spentRial,
    projectedRial: projected(ahead),
    lowRial: projected(Math.max(0, ahead - spread)),
    highRial: projected(ahead + spread),
    scheduledRial,
    lastMonthRial: netExpenseRial(transactionsInPeriod(transactions, meta.previousStart, meta.start)),
    day: meta.day,
    daysInMonth: meta.daysInMonth,
  };
}

export function forecastMonthlySpending(
  { transactions, settings, installmentPlans, cheques, debts }: Pick<
    FinanceSnapshot, 'transactions' | 'settings' | 'installmentPlans' | 'cheques' | 'debts'
  >,
  now: Date,
): MonthForecast {
  const window = currentMonthWindow(settings, now);
  const scheduledRial = upcomingDues(
    { plans: installmentPlans, cheques, debts },
    now,
    window.daysInMonth - window.day,
    settings.calendar,
  ).reduce((sum, due) => sum + (due.flow === 'out' ? due.amountRial : 0), 0);
  return forecastInWindow(transactions, now, scheduledRial, window);
}

export interface CategoryDelta {
  id: CategoryId;
  currentRial: number;
  previousRial: number;
  deltaRial: number;
}

export interface ChangeBreakdown {
  currentRial: number;
  previousRial: number;
  deltaRial: number;
  /** Largest movers first (by absolute change). */
  rows: CategoryDelta[];
}

/** This month so far vs last month over the same number of days, split by category. */
export function changeBreakdown(
  transactions: Transaction[],
  now: Date,
  limit = 5,
  settings: FinancialMonthSettings = {},
): ChangeBreakdown {
  const window = currentMonthWindow(settings, now);
  const { current, previous } = comparableMonthTransactions(transactions, window, now);
  const cur = categoryTotals(current);
  const prev = categoryTotals(previous);
  const ids = new Set([...Object.keys(cur), ...Object.keys(prev)] as CategoryId[]);
  const rows = [...ids]
    .map(id => {
      const currentRial = cur[id] ?? 0;
      const previousRial = prev[id] ?? 0;
      return { id, currentRial, previousRial, deltaRial: currentRial - previousRial };
    })
    .filter(r => r.deltaRial !== 0)
    .sort((a, b) => Math.abs(b.deltaRial) - Math.abs(a.deltaRial));
  const currentRial = netExpenseRial(current);
  const previousRial = netExpenseRial(previous);
  return {
    currentRial,
    previousRial,
    deltaRial: currentRial - previousRial,
    rows: rows.slice(0, limit),
  };
}
