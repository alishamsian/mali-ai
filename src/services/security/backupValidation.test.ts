import { BACKUP_FORMAT, buildSanitizedBackup, resolveBackupInput } from './backup';
import { encryptBackupPayload } from './backupCrypto';
import { emptySnapshot } from '../../database/schema/snapshot';
import type { FinancialAccount, Transaction } from '../../types/finance';
import { DEMO_ACCOUNTS, DEMO_BUDGETS, DEMO_BUDGET_CATEGORIES, DEMO_TRANSACTIONS } from '../../database/seed/demo';
import { migrateWealthSnapshot } from '../../features/wealth/migration/migrateAccounts';
import { useFinanceStore } from '../../store/finance/store';

const now = '2026-10-20T10:00:00.000Z';

const tx = (id: string, overrides: Record<string, unknown> = {}) =>
  ({
    id,
    userId: 'u',
    accountId: 'acc_1',
    type: 'purchase',
    direction: 'out',
    amountRial: 1_000,
    currency: 'IRR',
    categoryId: 'food',
    transactionDate: now,
    source: 'manual',
    fingerprint: `fp-${id}`,
    confidence: 1,
    isConfirmed: true,
    needsReview: false,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }) as Transaction;

const account = {
  id: 'acc_1',
  userId: 'u',
  kind: 'bank',
  name: 'ملت',
  balanceRial: 5_000,
  transactionCount: 1,
  createdAt: now,
  updatedAt: now,
} as FinancialAccount;

function backupJson(transactions: Transaction[], extra: Record<string, unknown> = {}) {
  const snap = emptySnapshot();
  snap.accounts = [account];
  snap.transactions = transactions;
  return JSON.stringify({ ...buildSanitizedBackup(snap), ...extra });
}

describe('backup content validation', () => {
  it('accepts a migrated legacy snapshot, including an overdrawn account and its history', () => {
    const s = emptySnapshot();
    s.accounts = [...DEMO_ACCOUNTS, { ...account, id: 'overdrawn', balanceRial: -10_000, kind: 'cash' }];
    s.transactions = DEMO_TRANSACTIONS;
    s.budgets = DEMO_BUDGETS;
    s.budgetCategories = DEMO_BUDGET_CATEGORIES;
    const migrated = migrateWealthSnapshot(s);
    expect(resolveBackupInput(JSON.stringify(buildSanitizedBackup(migrated))).ok).toBe(true);
  });

  it('rejects malformed data without replacing the working store', async () => {
    await useFinanceStore.getState().hydrate();
    const before = useFinanceStore.getState().snapshot;
    expect(useFinanceStore.getState().importBackupJson(backupJson([tx('bad', { categoryId: 'invalid' })]))).toEqual({ ok: false, error: 'schema' });
    expect(useFinanceStore.getState().snapshot).toBe(before);
  });

  it.each([
    { kind: 'invalid' }, { assetClass: 'invalid' }, { quantity: '10' },
    { details: { class: 'invalid' } }, { valueHistory: [null] },
    { details: { class: 'bank', currency: 'IRT', accountType: 'invalid' } },
    { details: { class: 'bank', currency: 'IRT', accountType: 'checking', cardLast4: 1234 } },
  ])('rejects malformed account fields %p', patch => {
    expect(resolveBackupInput(backupJson([], { accounts: [{ ...account, ...patch }] })).ok).toBe(false);
  });

  it.each(['budgetCategories', 'recurring', 'rules'])('rejects unknown categories in %s', key => {
    const rows = {
      budgetCategories: [{ id: 'bc', budgetId: 'b', categoryId: 'invalid', limitRial: 10 }],
      recurring: [{ id: 'r', merchant: 'shop', categoryId: 'invalid', amountRial: 10, frequency: 'monthly', nextExpectedDate: now }],
      rules: [{ id: 'r', matcher: 'shop', categoryId: 'invalid', createdAt: now }],
    };
    expect(resolveBackupInput(backupJson([], { [key]: rows[key as keyof typeof rows] })).ok).toBe(false);
  });

  it.each(['installmentPlans', 'cheques', 'debts', 'goals', 'rules', 'budgets', 'recurring'])('rejects null rows in %s without replacing data', key => {
    expect(resolveBackupInput(backupJson([], { [key]: [null] })).ok).toBe(false);
  });
  it('rejects malformed nested installment payments', () => {
    expect(resolveBackupInput(backupJson([], { installmentPlans: [{ id: 'p', kind: 'loan', title: 'loan', createdAt: now, updatedAt: now, firstDueDate: now, installmentRial: 100, totalCount: 2, payments: [null] }] })).ok).toBe(false);
  });
  it('accepts a well-formed backup', () => {
    expect(resolveBackupInput(backupJson([tx('a'), tx('b')])).ok).toBe(true);
  });

  it.each([
    ['a missing id', { id: '' }],
    ['a non-numeric amount', { amountRial: '1000' }],
    ['a negative amount', { amountRial: -5 }],
    ['an unknown direction', { direction: 'sideways' }],
    ['an unparseable date', { transactionDate: 'yesterday' }],
    ['no account', { accountId: undefined }],
    ['an unknown category', { categoryId: 'not-a-category' }],
    ['an unknown type', { type: 'not-a-type' }],
    ['an unknown source', { source: 'not-a-source' }],
    ['an unknown currency', { currency: 'USD' }],
    ['a fractional Rial amount', { amountRial: 1.5 }],
    ['a non-text merchant', { merchant: { name: 'bad' } }],
    ['an invalid confidence', { confidence: 2 }],
    ['a non-boolean confirmation', { isConfirmed: 'yes' }],
    ['an invalid balance', { balanceAfterRial: '100' }],
  ])('rejects a transaction with %s', (_label, bad) => {
    expect(resolveBackupInput(backupJson([tx('a'), tx('b', bad)]))).toEqual({
      ok: false,
      error: 'schema',
    });
  });

  it('rejects duplicate transaction ids', () => {
    expect(resolveBackupInput(backupJson([tx('a'), tx('a')])).ok).toBe(false);
  });

  it('rejects an optional section that is not an array', () => {
    expect(resolveBackupInput(backupJson([tx('a')], { budgets: { oops: true } })).ok).toBe(false);
  });

  it('rejects a malformed account', () => {
    const json = JSON.parse(backupJson([tx('a')]));
    json.accounts = [{ ...account, balanceRial: null }];
    expect(resolveBackupInput(JSON.stringify(json)).ok).toBe(false);
  });

  it('still accepts a legacy v1 export without the format wrapper', () => {
    const legacy = { profile: emptySnapshot().profile, transactions: [tx('a')], accounts: [account] };
    expect(resolveBackupInput(JSON.stringify(legacy)).ok).toBe(true);
  });

  it('applies the same checks to encrypted backups', () => {
    const payload = JSON.parse(backupJson([tx('a', { amountRial: Number.NaN })]));
    payload.format = BACKUP_FORMAT;
    payload.transactions[0].amountRial = 'NaN';
    const encrypted = JSON.stringify(encryptBackupPayload(payload, 'correct horse'));
    expect(resolveBackupInput(encrypted, 'correct horse')).toEqual({ ok: false, error: 'schema' });
  });
});

it('recovers a full encrypted archive offline and can return to the previous local data', async () => {
  const state = () => useFinanceStore.getState();
  await state().hydrate();
  const previous = emptySnapshot();
  previous.profile.displayName = 'داده قبلی';
  previous.settings.lastBackupFileAt = '2026-10-20T09:00:00Z';
  useFinanceStore.setState({ snapshot: previous });
  state().persist();

  const archived = emptySnapshot();
  archived.profile.displayName = 'داده آرشیو';
  archived.settings.lastSuccessfulSmsSyncAt = now;
  archived.settings.lastBackupFileAt = now;
  archived.accounts = [account];
  archived.transactions = Array.from({ length: 1200 }, (_, index) => tx(`id-${index}`));
  archived.budgets = [{ id: 'budget', userId: 'u', period: 'monthly', year: 1405, month: 8, totalLimitRial: 120_000, createdAt: now }];
  archived.goals = [{ id: 'goal', userId: 'u', title: 'سفر', kind: 'travel', targetRial: 100_000, savedRial: 10_000, createdAt: now, updatedAt: now }];
  archived.installmentPlans = [{
    id: 'plan', kind: 'loan', title: 'قسط', installmentRial: 1000, totalCount: 5,
    firstDueDate: now, createdAt: now, updatedAt: now,
    accountId: account.id, payments: [{ index: 0, paidAt: now, amountRial: 1000, transactionId: 'id-0' }],
  }];
  archived.cheques = [{
    id: 'cheque', direction: 'issued', amountRial: 10_000, dueDate: now, counterparty: 'آزمایشی',
    status: 'pending', createdAt: now, updatedAt: now,
  }];
  archived.debts = [{
    id: 'debt', direction: 'borrowed', person: 'آزمایشی', amountRial: 5_000, date: now,
    settlements: [], createdAt: now, updatedAt: now,
  }];
  const password = 'correct horse';
  const raw = JSON.stringify(encryptBackupPayload(buildSanitizedBackup(archived), password));
  const prepared = resolveBackupInput(raw, password);
  expect(prepared.ok).toBe(true);
  expect(state().snapshot.profile.displayName).toBe('داده قبلی');
  if (!prepared.ok) throw new Error(prepared.error);
  expect(state().restorePreparedBackup(prepared.data)).toEqual({ ok: true });
  expect(state().backupRestorePointAvailable).toBe(true);
  const restored = state().snapshot;
  expect(restored.profile.displayName).toBe('داده آرشیو');
  expect(restored.transactions).toHaveLength(1200);
  expect(restored.accounts).toEqual(archived.accounts);
  expect(restored.budgets).toEqual(archived.budgets);
  expect(restored.goals).toEqual(archived.goals);
  expect(restored.installmentPlans).toEqual(archived.installmentPlans);
  expect(restored.cheques).toEqual(archived.cheques);
  expect(restored.debts).toEqual(archived.debts);
  expect(restored.settings.lastSuccessfulSmsSyncAt).toBeUndefined();
  expect(restored.settings.lastBackupFileAt).toBe(previous.settings.lastBackupFileAt);
  expect(state().undoBackupRestore()).toEqual({ ok: true });
  expect(state().snapshot.profile.displayName).toBe('داده قبلی');
  expect(state().snapshot.transactions).toHaveLength(0);
  expect(state().backupRestorePointAvailable).toBe(false);
}, 20_000);

it('rejects a correction whose bank observations are absent from the archive', () => {
  const correction = tx('correction', {
    balanceReconciliation: { fromTransactionId: 'missing-one', toTransactionId: 'missing-two' },
  });
  expect(resolveBackupInput(backupJson([correction]))).toEqual({ ok: false, error: 'schema' });
});
