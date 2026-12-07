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
  // Same stretch of last month (day 1 → this time of day N) for fair income/expense deltas.
  const prevMonth = monthlyTotals(
    transactionsInPeriod(snapshot.transactions, window.previousStart, new Date(sameTimeLastMonth)),
  );
  const pct = (a: number, b: number) => (b > 0 ? ((a - b) / b) * 100 : null);
  const accountsTotalRial = snapshot.accounts.reduce((sum, a) => sum + Math.max(0, a.balanceRial || 0), 0);
  // Days under the even daily share of the budget: a streak up to yesterday and the month best.
  const dailyLimit = limit != null && limit > 0 ? limit / window.daysInMonth : null;
  let streak = 0;
  let best = 0;
  if (dailyLimit != null) {
    let run = 0;
    for (let i = 0; i < daily.length - 1; i++) {
      run = daily[i] <= dailyLimit ? run + 1 : 0;
      best = Math.max(best, run);
    }
    streak = run;
  }
  const weekStatus = days.map((day, i) =>
    i === 6 ? 'today' : dailyLimit == null ? 'none' : day.rial <= dailyLimit ? 'under' : 'over',
  );
  // End-of-day offsets from today's balance for the last 31 days, rebuilt from money flows
  // so the balance wave exists from day one (market moves of gold/currency are not included).
  const seriesStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30);
  const flows = new Array<number>(31).fill(0);
  const accountFlows = new Map<string, number[]>();
  for (const tx of actualTransactions) {
    const index = localDaysBetween(seriesStart, new Date(tx.transactionDate));
    if (index >= 0 && index <= 30) {
      const delta = tx.direction === 'in' ? tx.amountRial : -tx.amountRial;
      flows[index] += delta;
      const own = accountFlows.get(tx.accountId) ?? new Array<number>(31).fill(0);
      own[index] += delta;
      accountFlows.set(tx.accountId, own);
    }
  }
  const offsetsOf = (dayFlows: number[]) => {
    const out = new Array<number>(31).fill(0);
    for (let i = 29; i >= 0; i--) {
      out[i] = out[i + 1] - dayFlows[i + 1];
    }
    return out;
  };
  const balanceOffsets = offsetsOf(flows);
  /** The same 31-day offsets per account, for the account chips on the balance card. */
  const accountOffsets: Record<string, number[]> = {};
  for (const [id, dayFlows] of accountFlows) {
    accountOffsets[id] = offsetsOf(dayFlows);
  }
  const left = monthlySpendAllowance(monthTx, month, window, limit, now).leftRial;
  return {
    accountsTotalRial,
    balanceOffsets,
    accountOffsets,
    seriesStartMs: seriesStart.getTime(),
    topAccounts: snapshot.accounts
      .filter(a => (a.balanceRial || 0) > 0)
      .sort((a, b) => b.balanceRial - a.balanceRial)
      .slice(0, 5)
      .map(a => ({ id: a.id, name: a.name, rial: a.balanceRial })),
    changeRial: baseline ? wealth.totalAssetsRial - baseline.assetsRial : null,
    incomePct: pct(month.incomeRial, prevMonth.incomeRial),
    expensePct: pct(month.expenseRial, prevMonth.expenseRial),
    streak,
    bestStreak: best,
    weekStatus,
    todayShareRial: Math.max(0, left) + days[6].rial,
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
    todayLeftRial: left,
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
