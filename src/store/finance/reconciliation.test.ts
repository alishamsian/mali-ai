import { emptySnapshot } from '../../database/schema/snapshot';
import { monthlyTotals } from '../../engine/insights/analytics';
import { findBalanceGaps } from '../../engine/reconcile/balanceGaps';
import type { FinancialAccount, Transaction } from '../../types/finance';
import { useFinanceStore } from './store';

const state = () => useFinanceStore.getState();
const at = (day: number) => `2026-11-${day}T10:00:00.000Z`;
const account = (id: string): FinancialAccount => ({
  id,
  userId: 'local-user',
  kind: 'bank',
  name: id,
  balanceRial: 0,
  transactionCount: 0,
  createdAt: at(10),
  updatedAt: at(10),
});
const sms = (
  id: string,
  day: number,
  amountRial: number,
  balanceAfterRial?: number,
): Transaction => ({
  id,
  userId: 'local-user',
  accountId: 'second',
  type: 'purchase',
  direction: 'out',
  source: 'android_sms',
  amountRial,
  balanceAfterRial,
  currency: 'IRR',
  categoryId: 'other',
  transactionDate: at(day),
  createdAt: at(day),
  updatedAt: at(day),
  fingerprint: id,
  isConfirmed: true,
  needsReview: false,
  confidence: 1,
});

function addGap() {
  state().addTransaction(sms('previous', 11, 15_000, 1_000_000));
  state().addTransaction(sms('next', 15, 150_000, 749_997));
  return findBalanceGaps(state().snapshot.transactions)[0];
}

beforeAll(async () => state().hydrate());
beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-11-20T12:00:00Z') });
  const snapshot = emptySnapshot();
  snapshot.settings.defaultAccountId = 'first';
  snapshot.accounts = [account('first'), account('second')];
  useFinanceStore.setState({ snapshot });
});
afterEach(() => {
  jest.useRealTimers();
});

test('registers an exact correction on the selected account and undo reopens the gap without changing balances', () => {
  const gap = addGap();
  const id = state().reconcileBalanceGap(gap);
  expect(id).not.toBeNull();
  expect(state().snapshot.transactions.find(tx => tx.id === id)).toMatchObject({
    amountRial: 100_003,
    accountId: 'second',
    transactionDate: at(15),
    source: 'manual',
  });
  expect(state().snapshot.accounts.map(row => row.balanceRial)).toEqual([0, 749_997]);
  expect(monthlyTotals(state().snapshot.transactions).expenseRial).toBe(265_003);
  expect(findBalanceGaps(state().snapshot.transactions)).toEqual([]);
  expect(state().reconcileBalanceGap(gap)).toBeNull();
  state().deleteTransaction(id!);
  expect(findBalanceGaps(state().snapshot.transactions)).toEqual([gap]);
  expect(state().snapshot.accounts.map(row => row.balanceRial)).toEqual([0, 749_997]);
});

test('late SMS reduces and eventually replaces a correction at batch commit', () => {
  const gap = addGap();
  const id = state().reconcileBalanceGap(gap)!;
  state().beginSmsBatch();
  state().addTransaction(sms('late-1', 12, 60_000, 940_000));
  state().endSmsBatch();
  expect(state().snapshot.transactions.find(tx => tx.id === id)?.amountRial).toBe(40_003);
  expect(monthlyTotals(state().snapshot.transactions).expenseRial).toBe(265_003);
  expect(findBalanceGaps(state().snapshot.transactions)).toEqual([]);
  state().addTransaction(sms('late-2', 13, 40_003));
  expect(state().snapshot.transactions.some(tx => tx.id === id)).toBe(false);
  expect(monthlyTotals(state().snapshot.transactions).expenseRial).toBe(265_003);
  expect(state().snapshot.accounts.find(row => row.id === 'second')?.balanceRial).toBe(749_997);
  expect(state().snapshot.syncQueue.find(item => item.entityId === id)?.operation).toBe('delete');
  expect(findBalanceGaps(state().snapshot.transactions)).toEqual([]);
  state().deleteTransaction('late-2');
  expect(findBalanceGaps(state().snapshot.transactions)[0].gapRial).toBe(-40_003);
});

test('rechecks a displayed gap against transactions that arrived while the confirmation was open', () => {
  const gap = addGap();
  state().addTransaction(sms('late', 13, 100_003));
  expect(state().reconcileBalanceGap(gap)).toBeNull();
});
