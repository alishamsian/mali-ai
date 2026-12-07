import type { CategoryId } from '../../../types/finance';
import { isCategoryId } from '../../../constants/categories';
import { categoryTotals, isExpenseLike, monthlyTotals } from '../../insights/analytics';
import { changeBreakdown, forecastMonthlySpending } from '../../insights/forecast';
import { currentMonthWindow } from '../../insights/monthPeriod';
import { currentMonthlyLimitRial, monthlySpendAllowance } from '../../insights/safeToSpend';
import { periodTransactions, type ToolContext } from '../context';
import type { CategoryAmount, Fact, Period, SummaryFocus } from '../facts';

const toCategoryAmount = (ctx: ToolContext, category: CategoryId, amountRial: number): CategoryAmount => ({
  category,
  label: ctx.labels[category],
  amountRial,
});

export function monthSummary(args: { period: Period; focus: SummaryFocus }, ctx: ToolContext): Fact {
  const totals = monthlyTotals(periodTransactions(ctx, args.period));
  return {
    kind: 'monthSummary',
    period: args.period,
    focus: args.focus,
    incomeRial: totals.incomeRial,
    expenseRial: totals.expenseRial,
    savingsRial: totals.savingsRial,
  };
}

function expenseByCategory(ctx: ToolContext, period: Period) {
  return categoryTotals(periodTransactions(ctx, period).filter(isExpenseLike));
}

export function categorySpend(args: { period: Period; category: CategoryId }, ctx: ToolContext): Fact {
  const amountRial = expenseByCategory(ctx, args.period)[args.category] ?? 0;
  return { kind: 'categorySpend', period: args.period, ...toCategoryAmount(ctx, args.category, amountRial) };
}

export function topCategories(args: { period: Period; limit: number }, ctx: ToolContext): Fact {
  const rows = Object.entries(expenseByCategory(ctx, args.period))
    .filter(([, amount]) => amount > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, args.limit)
    .flatMap(([id, amount]) => (isCategoryId(id) ? [toCategoryAmount(ctx, id, amount)] : []));
  return rows.length > 0 ? { kind: 'topCategories', period: args.period, rows } : { kind: 'noData', topic: 'categories' };
}

export function transfers(args: { period: Period }, ctx: ToolContext): Fact {
  const txs = periodTransactions(ctx, args.period);
  const moves = new Set(
    txs.flatMap(tx => (tx.transferId ? [tx.transferId] : tx.direction === 'internal' ? [tx.id] : [])),
  );
  return { kind: 'transfers', period: args.period, count: moves.size, totalRial: monthlyTotals(txs).transferRial };
}

export function forecast(_args: Record<string, never>, ctx: ToolContext): Fact {
  const result = forecastMonthlySpending(ctx.snapshot, ctx.now);
  return {
    kind: 'forecast',
    spentRial: result.spentRial,
    projectedRial: result.projectedRial,
    lowRial: result.lowRial,
    highRial: result.highRial,
    lastMonthRial: result.lastMonthRial,
    daysLeft: Math.max(0, result.daysInMonth - result.day),
  };
}

export function safeToSpend(_args: Record<string, never>, ctx: ToolContext): Fact {
  const monthTx = periodTransactions(ctx, 'current');
  const window = currentMonthWindow(ctx.snapshot.settings, ctx.now);
  const safe = monthlySpendAllowance(
    monthTx,
    monthlyTotals(monthTx),
    window,
    currentMonthlyLimitRial(ctx.snapshot),
    ctx.now,
  );
  return { kind: 'safeToSpend', basis: safe.basis, capRial: safe.capRial, leftRial: safe.leftRial };
}

export function monthChange(_args: Record<string, never>, ctx: ToolContext): Fact {
  const change = changeBreakdown(ctx.snapshot.transactions, ctx.now, 3, ctx.snapshot.settings);
  if (change.currentRial === 0 && change.previousRial === 0) {
    return { kind: 'noData', topic: 'monthChange' };
  }
  return {
    kind: 'monthChange',
    currentRial: change.currentRial,
    previousRial: change.previousRial,
    deltaRial: change.deltaRial,
    movers: change.rows.map(row => ({ ...toCategoryAmount(ctx, row.id, row.currentRial), deltaRial: row.deltaRial })),
  };
}
