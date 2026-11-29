import type { FinanceSnapshot } from '../../../database/schema/snapshot';
import {
  categoryTotals,
  expenseDeltaRial,
  monthlyTotals,
} from '../../../engine/insights/analytics';
import {
  currentMonthWindow,
  localDaysBetween,
  transactionsInPeriod,
  transactionsThrough,
} from '../../../engine/insights/monthPeriod';
import {
  averageRemainingBudgetRial,
  currentMonthlyLimitRial,
  monthlySpendAllowance,
} from '../../../engine/insights/safeToSpend';
import { liquidBalanceRial } from '../../../engine/obligations/dues';
import { forecastMonthlySpending } from '../../../engine/insights/forecast';
import { summarizeWealth } from '../../wealth/engine/portfolio';

export type DashboardInput = Pick<
  FinanceSnapshot,
  | 'accounts'
  | 'transactions'
  | 'settings'
  | 'budgets'
  | 'budgetCategories'
  | 'netWorthHistory'
  | 'installmentPlans'
  | 'cheques'
  | 'debts'
>;

/** A sample up to 3 days before «the same time last month» still counts as that time. */
const SAME_TIME_TOLERANCE_MS = 3 * 86_400_000;

function localDay(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

/** Financial figures shared by the home layout; never contains presentation/demo values. */
export function buildDashboardModel(snapshot: DashboardInput, now = new Date()) {
  const window = currentMonthWindow(snapshot.settings, now);
  const windowStart = window.start.getTime();
  const monthTx = transactionsInPeriod(snapshot.transactions, window.start, window.end, now);
  const month = monthlyTotals(monthTx);
  const wealth = summarizeWealth(snapshot, now);
  const cashRial = liquidBalanceRial(snapshot.accounts);
  const limit = currentMonthlyLimitRial(snapshot);
  const budgetRatio = limit != null ? month.expenseRial / limit : null;
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + index);
    return { key: localDay(date), date: date.toISOString(), rial: 0 };
  });
  const byDay = new Map(days.map(day => [day.key, day]));
  const actualTransactions = transactionsThrough(snapshot.transactions, now);
  for (const tx of actualTransactions) {
    const at = new Date(tx.transactionDate);
    const day = byDay.get(localDay(at));
    if (day) {
      day.rial += expenseDeltaRial(tx);
    }
  }
  days.forEach(day => {
    day.rial = Math.max(0, day.rial);
  });

  const history = (snapshot.netWorthHistory ?? [])
    .filter(point => Number.isFinite(point.assetsRial) && Date.parse(point.date) <= now.getTime())
    .slice()
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  // Change against the same point of last month (day 7 vs day 7), not the whole month:
  // a fair comparison early in the month, when most spending is still ahead.
  const previousStart = window.previousStart.getTime();
  const sameTimeLastMonth = previousStart + (now.getTime() - windowStart);
  const baseline =
    history
      .filter(
        point =>
          Date.parse(point.date) <= sameTimeLastMonth &&
          sameTimeLastMonth - Date.parse(point.date) <= SAME_TIME_TOLERANCE_MS,
      )
      .at(-1) ?? null;
  const changePct =
    baseline && baseline.assetsRial > 0
      ? ((wealth.totalAssetsRial - baseline.assetsRial) / baseline.assetsRial) * 100
      : null;
  // The sparkline still shows this month's own samples.
  const observed = history.filter(point => Date.parse(point.date) >= windowStart);
  const trend = observed.length >= 2 ? observed.map(point => point.assetsRial) : [];
  if (trend.length >= 2 && trend[trend.length - 1] !== wealth.totalAssetsRial) {
    trend.push(wealth.totalAssetsRial);
  }
  const daysLeft = window.daysInMonth - window.day + 1;
  const remainingRial = limit != null ? limit - month.expenseRial : null;
  // Running spend per day of the financial month so far: the Home chart.
  const daily = new Array<number>(window.day).fill(0);
  for (const tx of monthTx) {
    const index = localDaysBetween(window.start, new Date(tx.transactionDate));
    daily[index] += expenseDeltaRial(tx);
  }
  let running = 0;
  const spendCurve = daily.map(rial => {
    running += rial;
    return Math.max(0, running);
  });
  const byCategory = categoryTotals(monthTx);
  const categorySum = Object.values(byCategory).reduce((a, b) => a + Math.max(0, b), 0);
  const topCategories = Object.entries(byCategory)
    .filter(([, rial]) => rial > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([id, rial]) => ({ id, share: rial / Math.max(1, categorySum) }));
  return {
    totalAssetsRial: wealth.totalAssetsRial,
    netWorthRial: wealth.netWorthRial,
    monthDays: window.daysInMonth,
    projectedRial: forecastMonthlySpending(snapshot, now).projectedRial,
    spendCurve,
    topCategories,
    todayRial: days[6].rial,
    yesterdayRial: days[5].rial,
    daysLeft,
    remainingRial,
    perDayRial: remainingRial == null ? 0 : averageRemainingBudgetRial(remainingRial, daysLeft),
    todayLeftRial: monthlySpendAllowance(monthTx, month, window, limit, now).leftRial,
    cashRial,
    month,
    budgetRatio,
    budgetLimitRial: limit,
    week: days,
    trend,
    changePct,
    recent: actualTransactions
      .slice()
      .sort((a, b) => Date.parse(b.transactionDate) - Date.parse(a.transactionDate))
      .slice(0, 3),
  };
}

export type DashboardModel = ReturnType<typeof buildDashboardModel>;
