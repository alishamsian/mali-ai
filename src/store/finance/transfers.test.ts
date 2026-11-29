import { LocalFinanceDb } from '../../database/drivers/localDb';
import { getStorageDriver } from '../../database/drivers/storageBootstrap';
import { emptySnapshot } from '../../database/schema/snapshot';
import { monthlyTotals } from '../../engine/insights/analytics';
import { dayKeyLocal, summarizeDay } from '../../engine/insights/dailyLedger';
import { buildSanitizedBackup, checkBackupPayload } from '../../services/security/backup';
import type { FinancialAccount, Transaction } from '../../types/finance';
import { useFinanceStore } from './store';

const state = () => useFinanceStore.getState();
const at = (day: number) => `2026-11-${day}T10:00:00.000Z`;
const account = (id: string): FinancialAccount => ({
  id,
  userId: 'local-user',
  kind: 'bank',
  name: id,
  balanceRial: 20_000,
  transactionCount: 0,
  createdAt: at(10),
  updatedAt: at(10),
});
const draft = {
  sourceAccountId: 'a',
  destinationAccountId: 'b',
  amountRial: 1_000,
  transactionDate: at(20),
  notes: 'test',
};
const balances = () =>
  Object.fromEntries(state().snapshot.accounts.map(a => [a.id, a.balanceRial]));
const bankSms = (id: string, day: number, balanceAfterRial: number): Transaction => ({
  id,
  userId: 'local-user',
  accountId: 'a',
  balanceAfterRial,
  source: 'android_sms',
  type: 'purchase',
  direction: 'out',
  amountRial: 500,
  currency: 'IRR',
  categoryId: 'other',
  transactionDate: at(day),
  createdAt: at(day),
  updatedAt: at(day),
  fingerprint: id,
  confidence: 1,
  isConfirmed: true,
  needsReview: false,
});

beforeAll(async () => state().hydrate());
beforeEach(() => {
  jest.useFakeTimers({ now: new Date(at(28)) });
  const snapshot = emptySnapshot();
  snapshot.accounts = ['a', 'b', 'c', 'd'].map(account);
  useFinanceStore.setState({ snapshot });
  state().persist();
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('commits both legs and sync items in one durable write and reports one transfer', () => {
  const storage = getStorageDriver();
  const write = jest.spyOn(storage, 'set');
  const seen: number[] = [];
  const unsubscribe = useFinanceStore.subscribe(value =>
    seen.push(value.snapshot.transactions.length),
  );
  const result = state().saveManualTransfer(draft);
  unsubscribe();

  expect(result.ok).toBe(true);
  expect(write).toHaveBeenCalledTimes(1);
  expect(seen).toEqual([2]);
  const loaded = new LocalFinanceDb(storage).load();
  expect(loaded.transfers).toHaveLength(1);
  expect(loaded.transactions.map(tx => [tx.direction, tx.accountId, tx.transferId])).toEqual([
    ['out', 'a', loaded.transfers[0].id],
    ['in', 'b', loaded.transfers[0].id],
  ]);
  expect(loaded.syncQueue).toHaveLength(2);
  expect(balances()).toMatchObject({ a: 19_000, b: 21_000 });
  expect(monthlyTotals(loaded.transactions)).toMatchObject({
    incomeRial: 0,
    expenseRial: 0,
    transferRial: 1_000,
  });
  expect(summarizeDay(loaded.transactions, dayKeyLocal(at(20)))).toMatchObject({
    transferRial: 1_000,
    transferCount: 1,
    sources: { manual: 1_000 },
  });
});

test('a storage failure or stale destination leaves accounts, ledger and queue untouched', () => {
  const before = state().snapshot;
  expect(state().saveManualTransfer({ ...draft, destinationAccountId: 'gone' })).toEqual({
    ok: false,
    error: 'account',
  });
  expect(state().saveManualTransfer({ ...draft, destinationAccountId: 'a' })).toEqual({
    ok: false,
    error: 'same-account',
  });
  expect(state().saveManualTransfer({ ...draft, transactionDate: at(29) })).toEqual({
    ok: false,
    error: 'date',
  });

  const storage = getStorageDriver();
  const bytes = storage.get('mali.finance.v1');
  const write = jest.spyOn(storage, 'set').mockImplementation(() => {
    throw new Error('disk full');
  });
  const listener = jest.fn();
  const unsubscribe = useFinanceStore.subscribe(listener);
  expect(() => state().saveManualTransfer(draft)).toThrow('disk full');
  unsubscribe();
  expect(listener).not.toHaveBeenCalled();
  expect(state().snapshot).toBe(before);
  expect(storage.get('mali.finance.v1')).toBe(bytes);

  write.mockRestore();
  expect(state().saveManualTransfer(draft).ok).toBe(true);
  expect(state().snapshot.transactions).toHaveLength(2);
});

test('equal amounts never swap legs, and edit, delete and undo update both accounts together', () => {
  state().saveManualTransfer(draft);
  state().saveManualTransfer({ ...draft, sourceAccountId: 'c', destinationAccountId: 'd' });
  const first = state().snapshot.transfers.find(link => link.sourceAccountId === 'a')!;
  expect(first.destinationAccountId).toBe('b');
  expect(
    state().snapshot.transfers.find(link => link.sourceAccountId === 'c')?.destinationAccountId,
  ).toBe('d');
  const write = jest.spyOn(getStorageDriver(), 'set');
  expect(
    state().saveManualTransfer(
      { ...draft, destinationAccountId: 'd', amountRial: 3_000 },
      first.id,
    ),
  ).toEqual({
    ok: true,
    transactionId: first.outboundTransactionId,
  });
  expect(write).toHaveBeenCalledTimes(1);
  expect(balances()).toEqual({ a: 17_000, b: 20_000, c: 19_000, d: 24_000 });
  const after = state().snapshot.transfers.find(link => link.id === first.id)!;
  expect(after).toMatchObject({
    inboundTransactionId: first.inboundTransactionId,
    destinationAccountId: 'd',
    amountRial: 3_000,
  });
  expect(
    state().snapshot.syncQueue.filter(item =>
      [first.outboundTransactionId, first.inboundTransactionId].includes(item.entityId),
    ),
  ).toHaveLength(2);
  const removed = state().deleteTransaction(first.inboundTransactionId);
  expect(write).toHaveBeenCalledTimes(2);
  expect(removed).toHaveLength(2);
  expect(balances()).toEqual({ a: 20_000, b: 20_000, c: 19_000, d: 21_000 });
  expect(state().restoreDeletedTransactions(removed)).toBe(true);
  expect(write).toHaveBeenCalledTimes(3);
  expect(balances()).toEqual({ a: 17_000, b: 20_000, c: 19_000, d: 24_000 });
  expect(state().restoreDeletedTransactions(removed)).toBe(false);
});

test('an older SMS in a running scan preserves the transfer until a newer bank balance covers it', () => {
  state().beginSmsBatch();
  state().addTransaction(bankSms('older', 19, 19_500));
  expect(state().saveManualTransfer(draft).ok).toBe(true);
  state().endSmsBatch();
  expect(balances()).toMatchObject({ a: 18_500, b: 21_000 });
  state().addTransaction(bankSms('newer', 21, 18_500));
  expect(balances()).toMatchObject({ a: 18_500, b: 21_000 });
  state().deleteTransaction(state().snapshot.transfers[0].outboundTransactionId);
  expect(balances()).toMatchObject({ a: 18_500, b: 20_000 });
});

test('a historical transfer updates an unanchored account without reapplying it to a newer bank balance', () => {
  state().addTransaction(bankSms('newer', 21, 18_500));
  expect(state().saveManualTransfer(draft).ok).toBe(true);
  expect(balances()).toMatchObject({ a: 18_500, b: 21_000 });
});

test('complete legacy form transfers upgrade to editable pairs and partial marked backups fail validation', () => {
  const legacyOut: Transaction = {
    ...bankSms('tx_123_out', 20, 0),
    balanceAfterRial: undefined,
    source: 'manual',
    type: 'withdrawal',
    categoryId: 'transfer',
  };
  const legacyIn = {
    ...legacyOut,
    id: 'tx_123_in',
    accountId: 'b',
    direction: 'in',
    type: 'deposit',
  } as const;
  state().addTransaction(legacyOut);
  state().addTransaction(legacyIn);
  const link = state().snapshot.transfers[0];
  expect(link.id).toBe('mt_legacy_tx_123');
  const backup = buildSanitizedBackup(state().snapshot);
  expect(checkBackupPayload(backup).ok).toBe(true);
  expect(checkBackupPayload({ ...backup, transactions: backup.transactions.slice(0, 1) }).ok).toBe(
    false,
  );
  expect(state().deleteTransaction(link.inboundTransactionId)).toHaveLength(2);
});
