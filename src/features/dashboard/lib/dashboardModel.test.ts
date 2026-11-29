import { emptySnapshot } from '../../../database/schema/snapshot';
import type { FinancialAccount, Transaction } from '../../../types/finance';
import { budgetAlerts } from '../../../engine/budget/alerts';
import { dailySpendAllowance, monthToDateNet, summarizeDay } from '../../../engine/insights/dailyLedger';
import { changeBreakdown, forecastMonthlySpending } from '../../../engine/insights/forecast';
import { transactionsThrough } from '../../../engine/insights/monthPeriod';
import { buildProIntel } from '../../../engine/insights/pro';
import { monthsSpendSeries } from '../../../engine/insights/spendSeries';
import { buildWidgetState } from '../../../services/widget/widgetState';
import { formatTomanFromRial, displayUnitLabel } from '../../../utils/currency/money';
import { jalaliDayKey } from '../../../utils/dates/jalali';
import { buildDashboardModel } from './dashboardModel';

const now = new Date('2026-10-15T12:00:00Z');
const account = (
  id: string,
  amount: number,
  extra: Partial<FinancialAccount> = {},
): FinancialAccount => ({
  id,
  userId: 'u',
  kind: 'bank',
  name: id,
  balanceRial: amount,
  createdAt: now.toISOString(),
  updatedAt: now.toISOString(),
  transactionCount: 0,
  ...extra,
});
const tx = (id: string, amount: number, extra: Partial<Transaction> = {}): Transaction => ({
  id,
  userId: 'u',
  accountId: 'bank',
  type: 'purchase',
  direction: 'out',
  amountRial: amount,
  currency: 'IRR',
  categoryId: 'food',
  transactionDate: '2026-10-14T12:00:00Z',
  source: 'manual',
  fingerprint: id,
  confidence: 1,
  isConfirmed: true,
  needsReview: false,
  createdAt: now.toISOString(),
  updatedAt: now.toISOString(),
  ...extra,
});
function snapshot() {
  const data = emptySnapshot('u');
  data.settings.calendar = 'gregorian';
  return data;
}

test('total wealth includes gold while cash/bank excludes investments and asset wallets', () => {
  const data = snapshot();
  data.accounts = [
    account('bank', 100),
    account('cash', 20, { kind: 'cash' }),
    account('gold', 500, { kind: 'asset', assetClass: 'gold' }),
    account('crypto', 70, { kind: 'wallet', assetClass: 'crypto' }),
  ];
  expect(buildDashboardModel(data, now)).toMatchObject({ totalAssetsRial: 690, cashRial: 120 });
});

test('an empty or single-observation portfolio never invents growth or a trend chart', () => {
  const data = snapshot();
  expect(buildDashboardModel(data, now)).toMatchObject({
    changePct: null,
    trend: [],
    budgetRatio: null,
    cashRial: 0,
  });
  data.netWorthHistory = [
    { date: '2026-10-14T00:00:00Z', assetsRial: 100, liabilitiesRial: 0, netWorthRial: 100 },
  ];
  expect(buildDashboardModel(data, now)).toMatchObject({ changePct: null, trend: [] });
});

test('growth compares total assets with the same day of last month and ignores future samples', () => {
  const data = snapshot();
  data.accounts = [account('bank', 120)];
  data.netWorthHistory = [
    { date: '2026-09-14T12:00:00Z', assetsRial: 100, liabilitiesRial: 90, netWorthRial: 10 },
    { date: '2026-10-01T00:00:00Z', assetsRial: 105, liabilitiesRial: 90, netWorthRial: 15 },
    { date: '2026-10-14T00:00:00Z', assetsRial: 110, liabilitiesRial: 90, netWorthRial: 20 },
    { date: '2026-11-01T00:00:00Z', assetsRial: 999, liabilitiesRial: 0, netWorthRial: 999 },
  ];
  const model = buildDashboardModel(data, now);
  expect(model.changePct).toBe(20);
  expect(model.trend).toEqual([105, 110, 120]);
});

test('financial month, refunds and own transfers share the existing spending rules', () => {
  const data = snapshot();
  data.settings.financialMonthStartDay = 10;
  data.transactions = [
    tx('old', 500, { transactionDate: '2026-10-09T12:00:00Z' }),
    tx('expense', 200),
    tx('refund', 50, { type: 'refund', direction: 'in' }),
    tx('own', 1000, { transferId: 'own' }),
    tx('future', 999, { transactionDate: '2026-10-16T12:00:00Z' }),
  ];
  const model = buildDashboardModel(data, now);
  expect(model.month.expenseRial).toBe(150);
  expect(model.week.reduce((sum, day) => sum + day.rial, 0)).toBe(650);
  expect(model.recent.some(t => t.id === 'future')).toBe(false);
});

test('budget usage can exceed 100% without changing the actual percentage', () => {
  const data = snapshot();
  data.transactions = [tx('expense', 150)];
  data.budgets = [
    {
      id: 'b',
      userId: 'u',
      period: 'monthly',
      year: 2026,
      month: 10,
      totalLimitRial: 100,
      createdAt: now.toISOString(),
    },
  ];
  expect(buildDashboardModel(data, now).budgetRatio).toBe(1.5);
});

test('reports agree across a custom month with early refunds, exact-now entries and future transactions', () => {
  const data = snapshot();
  const at = (month: number, day: number, hour = 12) => new Date(2026, month - 1, day, hour).toISOString();
  const reportDate = new Date(at(10, 20));
  data.settings.financialMonthStartDay = 10;
  data.settings.budgetAlertsEnabled = true;
  data.settings.hideBalances = false;
  data.budgets = [{
    id: 'b', userId: 'u', period: 'monthly', year: 2026, totalLimitRial: 30_000_000, createdAt: at(9, 10),
  }];
  data.budgetCategories = [{ id: 'food', budgetId: 'b', categoryId: 'food', limitRial: 7_000_000 }];
  data.cheques = [
    { id: 'during', direction: 'issued', amountRial: 2_000_000, dueDate: at(11, 9), counterparty: 'الف', status: 'pending', createdAt: at(10, 10), updatedAt: at(10, 10) },
    { id: 'next', direction: 'issued', amountRial: 9_000_000, dueDate: at(11, 10), counterparty: 'ب', status: 'pending', createdAt: at(10, 10), updatedAt: at(10, 10) },
  ];
  data.transactions = [
    tx('refund', 2_000_000, { type: 'refund', direction: 'in', transactionDate: at(10, 10, 0) }),
    tx('purchase', 8_000_000, { transactionDate: at(10, 15) }),
    tx('card-to-card', 300_000, { type: 'transfer', categoryId: 'other', transactionDate: at(10, 20) }),
    tx('future', 999_000, { transactionDate: at(10, 20, 13) }),
    tx('own-out', 3_000_000, { transferId: 'own', transactionDate: at(10, 19) }),
    tx('own-in', 3_000_000, { transferId: 'own', direction: 'in', transactionDate: at(10, 19) }),
    tx('debt-repayment', 900_000, { debtId: 'debt', transactionDate: at(10, 19) }),
    tx('last-month-same-time', 1_900_000, { transactionDate: at(9, 20) }),
    tx('last-month-late', 400_000, { transactionDate: at(10, 9) }),
  ];
  const day = jalaliDayKey(reportDate);
  const home = buildDashboardModel(data, reportDate);
  const forecast = forecastMonthlySpending(data, reportDate);
  const analytics = monthsSpendSeries(data.transactions, reportDate, data.settings);
  const daily = summarizeDay(transactionsThrough(data.transactions, reportDate), day);
  const allowance = dailySpendAllowance(data, day, reportDate);

  expect(home.month).toMatchObject({ expenseRial: 6_300_000, incomeRial: 0, transferRial: 3_000_000 });
  expect(home.spendCurve.at(-1)).toBe(6_300_000);
  expect(home.recent.map(row => row.id)).not.toContain('future');
  expect(home.todayRial).toBe(daily.expenseRial);
  expect(daily.expenseRial).toBe(300_000);
  expect(monthToDateNet(data.transactions, day, data.settings, reportDate)).toBe(-6_300_000);
  expect(analytics.points.at(-1)).toMatchObject({ label: 'اکتبر', current: 6_300_000 });
  expect(forecast).toMatchObject({ spentRial: 6_300_000, lastMonthRial: 2_300_000, scheduledRial: 2_000_000 });
  expect(home.projectedRial).toBe(forecast.projectedRial);
  expect(changeBreakdown(data.transactions, reportDate, 5, data.settings))
    .toMatchObject({ currentRial: 6_300_000, previousRial: 1_900_000 });
  expect(buildProIntel(data.transactions, 0, reportDate, data).monthExpenseRial).toBe(6_300_000);
  expect(budgetAlerts(data, reportDate)).toEqual([
    expect.objectContaining({ categoryId: 'food', usedRial: 6_000_000 }),
  ]);
  expect(allowance).toEqual({ remainingMonthRial: 23_700_000, dailyAllowanceRial: 1_128_571, daysLeft: 21 });
  expect(home.remainingRial).toBe(allowance?.remainingMonthRial);
  expect(home.perDayRial).toBe(allowance?.dailyAllowanceRial);
  expect(home.todayLeftRial).toBe(842_857);
  expect(buildWidgetState(data, reportDate).amount)
    .toBe(`${formatTomanFromRial(842_857)} ${displayUnitLabel()}`);
});
