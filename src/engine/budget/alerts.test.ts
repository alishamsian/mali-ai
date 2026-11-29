import { budgetAlerts, monthStartMs } from './alerts';
import { startOfJalaliMonth } from '../../utils/dates/jalali';
import type { BudgetCategory, Transaction } from '../../types/finance';
import { emptySnapshot } from '../../database/schema/snapshot';

describe('budget spending accuracy', () => {
  const now = new Date('2026-11-02T09:00:00+03:30');
  function input() {
    const s = emptySnapshot();
    s.settings.budgetAlertsEnabled = true;
    s.budgets = [{ id: 'active', userId: 'u', period: 'monthly', year: 1405, totalLimitRial: 1_000_000, createdAt: now.toISOString() }];
    s.budgetCategories = [{ id: 'cat', budgetId: 'active', categoryId: 'food', limitRial: 1_000_000 }];
    s.transactions = [{ id: 'spend', type: 'purchase', direction: 'out', amountRial: 900_000, categoryId: 'food', transactionDate: now.toISOString() } as Transaction];
    return s;
  }
  it('subtracts refunds before deciding whether to warn', () => {
    const s = input();
    s.transactions.push({ ...s.transactions[0], id: 'refund', type: 'refund', direction: 'in', amountRial: 400_000 });
    expect(budgetAlerts(s, now)).toEqual([]);
  });
  it('excludes future transactions, including later today', () => {
    const s = input();
    s.transactions[0].transactionDate = new Date(now.getTime() + 1).toISOString();
    expect(budgetAlerts(s, now)).toEqual([]);
  });
  it('uses only the latest monthly budget, regardless of array order', () => {
    const s = input();
    s.budgets.unshift({ ...s.budgets[0], id: 'old', createdAt: '2025-01-01T00:00:00Z' });
    s.budgetCategories.unshift({ ...s.budgetCategories[0], id: 'oldcat', budgetId: 'old', limitRial: 10 });
    expect(budgetAlerts(s, now)).toMatchObject([{ limitRial: 1_000_000, usedRial: 900_000 }]);
    s.budgets = [];
    expect(budgetAlerts(s, now)).toEqual([]);
  });
});

describe('budgetAlerts jalali month', () => {
  it('uses jalali month start', () => {
    const now = new Date('2026-08-27T12:00:00.000Z');
    expect(monthStartMs(now)).toBe(startOfJalaliMonth(now.toISOString()).getTime());
  });

  it('flags over-budget categories in current jalali month', () => {
    const now = new Date('2026-08-27T12:00:00.000Z');
    const start = startOfJalaliMonth(now.toISOString()).toISOString();
    const txs: Transaction[] = [
      {
        id: '1',
        userId: 'u',
        accountId: 'a',
        type: 'purchase',
        direction: 'out',
        amountRial: 900_000,
        currency: 'IRR',
        categoryId: 'food',
        transactionDate: start,
        createdAt: start,
        updatedAt: start,
        source: 'manual',
        fingerprint: 'f1',
        isConfirmed: true,
        needsReview: false,
        confidence: 1,
      },
    ];
    const cats: BudgetCategory[] = [
      {
        id: 'bc1',
        budgetId: 'b1',
        categoryId: 'food',
        limitRial: 1_000_000,
      },
    ];
    const alerts = budgetAlerts(
      { transactions: txs, budgetCategories: cats, settings: { budgetAlertsEnabled: true } },
      now,
    );
    expect(alerts).toHaveLength(1);
    expect(alerts[0].ratio).toBeGreaterThanOrEqual(0.8);
  });
});
