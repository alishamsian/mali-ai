import { emptySnapshot } from '../../database/schema/snapshot';
import { dataHealth } from './dataHealth';
import type { FinancialAccount, Transaction } from '../../types/finance';

const now = new Date('2026-11-10T12:00:00Z');
const account = (id: string) => ({ id, kind: 'bank' } as FinancialAccount);
const sms = (
  id: string,
  at: string,
  direction: 'in' | 'out',
  amountRial: number,
  balanceAfterRial: number,
) =>
  ({
    id,
    accountId: 'a',
    source: 'android_sms',
    transactionDate: at,
    direction,
    amountRial,
    balanceAfterRial,
    isConfirmed: true,
    needsReview: false,
  } as Transaction);

test('the same account intervals supply the comparison counts and the discrepancies', () => {
  const snapshot = emptySnapshot();
  snapshot.accounts = [account('a'), account('b')];
  snapshot.transactions = [
    sms('1', '2026-11-01T10:00:00Z', 'in', 1_000_000, 10_000_000),
    sms('2', '2026-11-02T10:00:00Z', 'out', 2_000_000, 8_000_000),
    sms('3', '2026-11-03T10:00:00Z', 'out', 1_000_000, 6_500_000),
  ];
  snapshot.settings.lastBackupFileAt = '2026-11-09T09:00:00Z';
  const health = dataHealth(snapshot, now);
  expect(health.lastSmsAt).toBe('2026-11-03T10:00:00Z');
  expect(health.lastBackupAt).toBe('2026-11-09T09:00:00Z');
  expect(health.accountHealth).toMatchObject([
    { status: 'gap', matched: 1, checked: 2, gapCount: 1 },
    { status: 'insufficient', checked: 0 },
  ]);
  expect(health.gaps[0]).toMatchObject({
    gapRial: -500_000,
    fromTransactionId: '2',
    toTransactionId: '3',
  });
});

test('zero or one current observation is insufficient, and old observations fall outside the window', () => {
  const snapshot = emptySnapshot();
  expect(dataHealth(snapshot, now).accountHealth).toEqual([]);
  snapshot.accounts = [account('a')];
  snapshot.transactions = [
    sms('old-1', '2026-07-01T10:00:00Z', 'in', 100_000, 500_000),
    sms('old-2', '2026-07-02T10:00:00Z', 'out', 100_000, 400_000),
  ];
  expect(dataHealth(snapshot, now).accountHealth[0]).toMatchObject({ status: 'stale', checked: 0 });
  snapshot.transactions = [sms('only', '2026-11-03T10:00:00Z', 'out', 100_000, 400_000)];
  expect(dataHealth(snapshot, now).accountHealth[0]).toMatchObject({
    status: 'insufficient',
    checked: 0,
  });
});

test('pending SMS and an unsuccessful scan are surfaced independently of the last successful scan', () => {
  const snapshot = emptySnapshot();
  snapshot.accounts = [account('a')];
  snapshot.transactions = [
    {
      ...sms('pending', '2026-11-03T10:00:00Z', 'out', 100_000, 400_000),
      needsReview: true,
      isConfirmed: false,
    },
  ];
  snapshot.settings.smsProcessingEnabled = true;
  snapshot.settings.lastSuccessfulSmsSyncAt = '2026-11-08T00:00:00Z';
  snapshot.settings.lastSmsScanFailure = 'permission';
  snapshot.settings.lastManualBackupAt = '2026-11-09T09:00:00Z';
  const health = dataHealth(snapshot, now);
  expect(health).toMatchObject({
    scanFailure: 'permission',
    lastScanAt: '2026-11-08T00:00:00Z',
    reviewCount: 1,
  });
  expect(health.lastBackupAt).toBeUndefined();
  expect(health.accountHealth[0]).toMatchObject({ status: 'review', checked: 0 });
});
