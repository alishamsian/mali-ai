import type { Transaction } from '../../../types/finance';
import { isIncomeLike } from '../../insights/analytics';
import { topMerchants as merchantHabits } from '../../insights/habits';
import type { ToolContext } from '../context';
import type { Fact } from '../facts';

export function balance(_args: Record<string, never>, { snapshot }: ToolContext): Fact {
  const totalRial = snapshot.accounts.reduce((sum, account) => sum + account.balanceRial, 0);
  return { kind: 'balance', totalRial, accountCount: snapshot.accounts.length };
}

export function reviewQueue(_args: Record<string, never>, { snapshot }: ToolContext): Fact {
  return {
    kind: 'reviewQueue',
    reviewCount: snapshot.transactions.filter(tx => tx.needsReview).length,
    unknownSmsCount: snapshot.unknownSms.length,
  };
}

export function lastTransaction(_args: Record<string, never>, { snapshot, now }: ToolContext): Fact {
  const nowMs = now.getTime();
  const last = snapshot.transactions
    .filter(tx => Date.parse(tx.transactionDate) <= nowMs)
    .reduce<Transaction | null>(
      (latest, tx) => (!latest || tx.transactionDate > latest.transactionDate ? tx : latest),
      null,
    );
  if (!last) {
    return { kind: 'noData', topic: 'transactions' };
  }
  return {
    kind: 'lastTransaction',
    merchant: last.merchant?.trim() || null,
    amountRial: last.amountRial,
    date: last.transactionDate,
    isIncome: isIncomeLike(last),
  };
}

export function topMerchants(args: { days: number }, { snapshot, now }: ToolContext): Fact {
  const rows = merchantHabits(snapshot.transactions, now, args.days, 3).map(habit => ({
    name: habit.name,
    count: habit.count,
    totalRial: habit.totalRial,
  }));
  return rows.length > 0 ? { kind: 'topMerchants', days: args.days, rows } : { kind: 'noData', topic: 'merchants' };
}
