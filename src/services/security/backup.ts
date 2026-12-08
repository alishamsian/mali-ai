import type { FinanceSnapshot } from '../../database/schema/snapshot';
import {
  decryptBackupEnvelope,
  ENCRYPTED_BACKUP_FORMAT,
  type EncryptedBackupEnvelope,
} from './backupCrypto';
import { transactionForExport } from './transactionPrivacy';
import { backupSectionsValid } from './backupSections';
import { isCategoryId } from '../../constants/categories';
import { accountDetailsValid } from './backupWealth';
import { clearGuestPreview } from '../../database/seed/guestPreview';
import { groupManualTransfers, manualTransferPair } from '../../engine/transfer/manual';

export const BACKUP_FORMAT = 'mali-backup' as const;
export const BACKUP_FORMAT_VERSION = 2;

export type BackupPayload = {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  profile: FinanceSnapshot['profile'];
  settings: FinanceSnapshot['settings'];
  accounts: FinanceSnapshot['accounts'];
  transactions: FinanceSnapshot['transactions'];
  budgets: FinanceSnapshot['budgets'];
  budgetCategories: FinanceSnapshot['budgetCategories'];
  goals: FinanceSnapshot['goals'];
  recurring: FinanceSnapshot['recurring'];
  rules: FinanceSnapshot['rules'];
  transfers: FinanceSnapshot['transfers'];
  netWorthHistory?: FinanceSnapshot['netWorthHistory'];
  installmentPlans?: FinanceSnapshot['installmentPlans'];
  cheques?: FinanceSnapshot['cheques'];
  debts?: FinanceSnapshot['debts'];
  challenges?: FinanceSnapshot['challenges'];
};

export function buildSanitizedBackup(snapshot: FinanceSnapshot): BackupPayload {
  snapshot = clearGuestPreview(snapshot);
  // Fields are listed one by one: unknownSms (raw SMS text) and syncQueue never leave the device.
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    profile: snapshot.profile,
    settings: {
      ...snapshot.settings,
      pinHash: undefined,
      lastBackupFileAt: undefined,
      lastSmsScanFailure: undefined,
    },
    accounts: snapshot.accounts,
    transactions: snapshot.transactions.map(transactionForExport),
    budgets: snapshot.budgets,
    budgetCategories: snapshot.budgetCategories,
    goals: snapshot.goals ?? [],
    recurring: snapshot.recurring ?? [],
    rules: snapshot.rules,
    transfers: snapshot.transfers,
    netWorthHistory: snapshot.netWorthHistory,
    installmentPlans: snapshot.installmentPlans ?? [],
    cheques: snapshot.cheques ?? [],
    debts: snapshot.debts ?? [],
    challenges: snapshot.challenges ?? [],
  };
}

export function validateBackupJson(raw: string): BackupResult {
  try {
    return decodePlainBackup(JSON.parse(raw));
  } catch {
    return { ok: false, error: 'parse' };
  }
}

function decodePlainBackup(input: unknown): BackupResult {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'invalid' };
  }
  const parsed = input as Partial<BackupPayload>;
  if (parsed.format === BACKUP_FORMAT) {
    if (!Number.isInteger(parsed.version) || parsed.version! < 1 || parsed.version! > BACKUP_FORMAT_VERSION) {
      return { ok: false, error: 'version' };
    }
    if (!Array.isArray(parsed.transactions) || !Array.isArray(parsed.accounts)) {
      return { ok: false, error: 'schema' };
    }
    return { ok: true, data: parsed as BackupPayload };
  }
  if (parsed.format != null) {
    return { ok: false, error: 'format' };
  }
  // legacy v1 export without format wrapper
  if (Array.isArray(parsed.transactions) && parsed.profile) {
    return {
      ok: true,
      data: {
        format: BACKUP_FORMAT,
        version: 1,
        exportedAt: (parsed as { exportedAt?: string }).exportedAt ?? new Date().toISOString(),
        profile: parsed.profile as FinanceSnapshot['profile'],
        settings: (parsed.settings ?? {}) as FinanceSnapshot['settings'],
        accounts: (parsed.accounts ?? []) as FinanceSnapshot['accounts'],
        transactions: (parsed.transactions ?? []) as FinanceSnapshot['transactions'],
        budgets: (parsed.budgets ?? []) as FinanceSnapshot['budgets'],
        budgetCategories: (parsed.budgetCategories ?? []) as FinanceSnapshot['budgetCategories'],
        goals: (parsed.goals ?? []) as FinanceSnapshot['goals'],
        recurring: (parsed.recurring ?? []) as FinanceSnapshot['recurring'],
        rules: (parsed.rules ?? []) as FinanceSnapshot['rules'],
        transfers: (parsed.transfers ?? []) as FinanceSnapshot['transfers'],
        netWorthHistory: parsed.netWorthHistory as FinanceSnapshot['netWorthHistory'],
        installmentPlans: parsed.installmentPlans,
        cheques: parsed.cheques,
        debts: parsed.debts,
        challenges: parsed.challenges,
      },
    };
  }
  return { ok: false, error: 'format' };
}

export type BackupResult = { ok: true; data: BackupPayload } | { ok: false; error: string };

const OPTIONAL_ARRAYS = [
  'budgets',
  'budgetCategories',
  'goals',
  'recurring',
  'rules',
  'transfers',
  'netWorthHistory',
] as const;
const DIRECTIONS = new Set(['in', 'out', 'internal']);
const TYPES = new Set(['deposit', 'withdrawal', 'purchase', 'transfer', 'fee', 'refund', 'reversal', 'unknown']);
const SOURCES = new Set(['android_sms', 'ios_message_filter', 'open_banking', 'csv', 'manual']);
const KINDS = new Set(['bank', 'wallet', 'cash', 'card', 'asset']);

const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isAmount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isRial = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);
const isDate = (v: unknown) => isText(v) && Number.isFinite(Date.parse(v));
const optionalStrings = (r: Record<string, unknown>, keys: string[]) => keys.every(k => r[k] == null || typeof r[k] === 'string');

/** Shared with cloud restore: the minimum a record needs before it may enter the store. */
export function transactionLooksValid(tx: unknown): boolean {
  if (!tx || typeof tx !== 'object') {
    return false;
  }
  const t = tx as Record<string, unknown>;
  return (
    isText(t.id) &&
    isText(t.userId) &&
    isText(t.accountId) &&
    isRial(t.amountRial) &&
    t.amountRial >= 0 &&
    DIRECTIONS.has(t.direction as string) &&
    TYPES.has(t.type as string) &&
    SOURCES.has(t.source as string) &&
    (t.currency === 'IRR' || t.currency === 'IRT') &&
    isCategoryId(t.categoryId) &&
    isDate(t.transactionDate) && isDate(t.createdAt) && isDate(t.updatedAt) &&
    isText(t.fingerprint) &&
    isAmount(t.confidence) && t.confidence >= 0 && t.confidence <= 1 &&
    typeof t.isConfirmed === 'boolean' && typeof t.needsReview === 'boolean' &&
    (t.balanceAfterRial == null || isRial(t.balanceAfterRial)) &&
    (t.manualTransferId == null || (isText(t.manualTransferId) && t.source === 'manual')) &&
    (t.balanceReconciliation == null || (
      t.source === 'manual' && (t.direction === 'in' || t.direction === 'out') &&
      t.balanceAfterRial == null && typeof t.balanceReconciliation === 'object' &&
      isText((t.balanceReconciliation as Record<string, unknown>).fromTransactionId) &&
      isText((t.balanceReconciliation as Record<string, unknown>).toTransactionId) &&
      (t.balanceReconciliation as Record<string, unknown>).fromTransactionId !==
        (t.balanceReconciliation as Record<string, unknown>).toTransactionId
    )) &&
    (t.confidenceBreakdown == null || (
      typeof t.confidenceBreakdown === 'object' &&
      ['bank', 'amount', 'type', 'currency', 'merchant', 'overall'].every(k => {
        const value = (t.confidenceBreakdown as Record<string, unknown>)[k];
        return isAmount(value) && value >= 0 && value <= 1;
      })
    )) &&
    optionalStrings(t, ['merchant', 'description', 'cardLast4', 'sourceId', 'sourceSmsId', 'sourceSmsPreview', 'parserVersion', 'transferId', 'debtId', 'notes', 'receiptNote', 'receiptCode', 'mergedFromId'])
  );
}

export function accountLooksValid(account: unknown): boolean {
  if (!account || typeof account !== 'object') {
    return false;
  }
  const a = account as Record<string, unknown>;
  return isText(a.id) && isText(a.userId) && typeof a.name === 'string' &&
    KINDS.has(a.kind as string) && isRial(a.balanceRial) &&
    Number.isSafeInteger(a.transactionCount) && (a.transactionCount as number) >= 0 &&
    isDate(a.createdAt) && isDate(a.updatedAt) &&
    (a.lastSyncAt == null || isDate(a.lastSyncAt)) &&
    optionalStrings(a, ['bankId', 'cardLast4', 'notes']) && accountDetailsValid(a);
}

/**
 * Item-level checks shared by plain and encrypted backups. A restore replaces the whole
 * store, so one malformed row rejects the file instead of half-importing broken data.
 */
export function checkBackupPayload(data: BackupPayload): BackupResult {
  if (data.format !== BACKUP_FORMAT || !Number.isInteger(data.version) ||
    data.version < 1 || data.version > BACKUP_FORMAT_VERSION) {
    return { ok: false, error: 'version' };
  }
  if (!data.profile || !backupSectionsValid(data) || !Array.isArray(data.transactions) || !Array.isArray(data.accounts)) {
    return { ok: false, error: 'schema' };
  }
  for (const key of OPTIONAL_ARRAYS) {
    if (data[key] != null && !Array.isArray(data[key])) {
      return { ok: false, error: 'schema' };
    }
  }
  if (data.settings != null && typeof data.settings !== 'object') {
    return { ok: false, error: 'schema' };
  }
  if (!data.transactions.every(transactionLooksValid) || !data.accounts.every(accountLooksValid)) {
    return { ok: false, error: 'schema' };
  }
  const ids = new Set(data.transactions.map(tx => tx.id));
  const accountIds = new Set(data.accounts.map(a => a.id));
  if (ids.size !== data.transactions.length || accountIds.size !== data.accounts.length) {
    return { ok: false, error: 'schema' };
  }
  if ([...groupManualTransfers(data.transactions).values()].some(rows => !manualTransferPair(rows))) {
    return { ok: false, error: 'schema' };
  }
  const byId = new Map(data.transactions.map(tx => [tx.id, tx]));
  for (const tx of data.transactions) {
    if (!tx.balanceReconciliation) {
      continue;
    }
    const { fromTransactionId, toTransactionId } = tx.balanceReconciliation;
    const from = byId.get(fromTransactionId);
    const to = byId.get(toTransactionId);
    if (!from || !to || [from, to].some(anchor =>
      anchor.source !== 'android_sms' || anchor.accountId !== tx.accountId || anchor.balanceAfterRial == null,
    )) {
      return { ok: false, error: 'schema' };
    }
  }
  return { ok: true, data };
}

export function resolveBackupInput(raw: string, password?: string): BackupResult {
  try {
    const parsed = JSON.parse(raw) as EncryptedBackupEnvelope | null;
    let result: BackupResult;
    if (parsed?.format === ENCRYPTED_BACKUP_FORMAT) {
      if (!password) {
        return { ok: false, error: 'password-required' };
      }
      result = decryptBackupEnvelope(parsed, password);
    } else {
      result = decodePlainBackup(parsed);
    }
    return result.ok ? checkBackupPayload(result.data) : result;
  } catch {
    return { ok: false, error: 'parse' };
  }
}
