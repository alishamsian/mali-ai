import type { BalanceReconciliation, Transaction } from '../../types/finance';

export interface BalanceGap extends BalanceReconciliation {
  accountId: string;
  /** Positive for unexplained money in, negative for unexplained money out. */
  gapRial: number;
  fromDate: string;
  toDate: string;
}

const TOLERANCE_RIAL = 10_000;
export const BALANCE_LOOKBACK_DAYS = 60;
const DAY_MS = 86_400_000;

const signedAmount = (tx: Transaction) => (tx.direction === 'in' ? tx.amountRial : -tx.amountRial);

function compareMessages(a: Transaction, b: Transaction): number {
  const date = Date.parse(a.transactionDate) - Date.parse(b.transactionDate);
  if (date) {
    return date;
  }
  // Android provider ids are integers and distinguish messages recorded in the same second.
  return (a.sourceSmsId ?? a.id).localeCompare(b.sourceSmsId ?? b.id, undefined, { numeric: true });
}

/** One pass per account over trusted bank movements between consecutive balance observations. */
function accountIntervals(messages: Transaction[]): BalanceGap[] {
  let previous: Transaction | undefined;
  let interveningRial = 0;
  const intervals: BalanceGap[] = [];
  for (const tx of messages.sort(compareMessages)) {
    if (tx.balanceAfterRial == null) {
      interveningRial += signedAmount(tx);
      continue;
    }
    if (previous) {
      intervals.push({
        accountId: tx.accountId,
        fromTransactionId: previous.id,
        toTransactionId: tx.id,
        fromDate: previous.transactionDate,
        toDate: tx.transactionDate,
        gapRial:
          tx.balanceAfterRial - previous.balanceAfterRial! - interveningRial - signedAmount(tx),
      });
    }
    previous = tx;
    interveningRial = 0;
  }
  return intervals;
}

/**
 * Reapply an explicit historical correction to the remaining differences within its original
 * observations. Late SMS can reduce or replace it. They cannot expand the approved amount.
 */
export function reconcileBankBalances(transactions: Transaction[], now = new Date()) {
  const end = now.getTime();
  const since = end - BALANCE_LOOKBACK_DAYS * DAY_MS;
  const messages = new Map<string, Transaction[]>();
  const corrections = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    if (tx.balanceReconciliation) {
      const rows = corrections.get(tx.accountId) ?? [];
      rows.push(tx);
      corrections.set(tx.accountId, rows);
    } else if (
      tx.source === 'android_sms' &&
      !tx.needsReview &&
      tx.isConfirmed !== false &&
      (tx.direction === 'in' || tx.direction === 'out') &&
      Date.parse(tx.transactionDate) <= end
    ) {
      const rows = messages.get(tx.accountId) ?? [];
      rows.push(tx);
      messages.set(tx.accountId, rows);
    }
  }

  const accounts = new Map<string, { checked: number; matched: number; reconciled: number }>();
  const gaps: BalanceGap[] = [];
  const effectiveAmounts = new Map<string, number>();

  for (const accountId of new Set([...messages.keys(), ...corrections.keys()])) {
    const intervals = accountIntervals(messages.get(accountId) ?? []);
    const byFrom = new Map(intervals.map((row, index) => [row.fromTransactionId, index]));
    const byTo = new Map(intervals.map((row, index) => [row.toTransactionId, index]));
    const remainder = intervals.map(row => row.gapRial);

    for (const tx of (corrections.get(accountId) ?? []).sort(
      (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
    )) {
      const link = tx.balanceReconciliation!;
      const start = byFrom.get(link.fromTransactionId);
      const finish = byTo.get(link.toTransactionId);
      let applied = 0;
      if (start != null && finish != null && start <= finish) {
        const sign = tx.direction === 'in' ? 1 : -1;
        const net = remainder.slice(start, finish + 1).reduce((sum, rial) => sum + rial, 0) * sign;
        const limit = Math.min(tx.amountRial, Math.max(0, net));
        for (let i = finish; i >= start && applied < limit; i -= 1) {
          const take = Math.min(limit - applied, Math.max(0, remainder[i] * sign));
          remainder[i] -= take * sign;
          applied += take;
        }
      }
      effectiveAmounts.set(tx.id, applied);
    }

    const totals = { checked: 0, matched: 0, reconciled: 0 };
    intervals.forEach((row, index) => {
      if (Date.parse(row.toDate) < since) {
        return;
      }
      totals.checked += 1;
      if (Math.abs(remainder[index]) > TOLERANCE_RIAL) {
        gaps.push({ ...row, gapRial: remainder[index] });
      } else if (Math.abs(row.gapRial) <= TOLERANCE_RIAL) {
        totals.matched += 1;
      } else {
        totals.reconciled += 1;
      }
    });
    accounts.set(accountId, totals);
  }

  gaps.sort((a, b) => Date.parse(b.toDate) - Date.parse(a.toDate));
  return { gaps, accounts, effectiveAmounts };
}

export function findBalanceGaps(transactions: Transaction[], now = new Date()): BalanceGap[] {
  return reconcileBankBalances(transactions, now).gaps;
}
