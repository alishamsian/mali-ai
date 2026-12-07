import type { CategoryId, Transaction } from '../../types/finance';
import type { FinanceSnapshot } from '../../database/schema/snapshot';
import { currentMonthWindow, transactionsInPeriod } from '../insights/monthPeriod';
import type { Period } from './facts';

/** Everything a tool may read. Tools are pure functions of this. */
export type ToolContext = {
  snapshot: FinanceSnapshot;
  now: Date;
  /** The user's own category names, so answers match what the app shows. */
  labels: Record<CategoryId, string>;
};

/** Transactions of the current or previous financial month, honouring the user's start day. */
export function periodTransactions({ snapshot, now }: ToolContext, period: Period): Transaction[] {
  const window = currentMonthWindow(snapshot.settings, now);
  return period === 'current'
    ? transactionsInPeriod(snapshot.transactions, window.start, window.end, now)
    : transactionsInPeriod(snapshot.transactions, window.previousStart, window.start, now);
}
