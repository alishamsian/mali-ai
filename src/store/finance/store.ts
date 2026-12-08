import { create } from 'zustand';
import type { FinanceSnapshot } from '../../database/schema/snapshot';
import { emptySnapshot } from '../../database/schema/snapshot';
import { stripSeededDemo } from '../../database/seed/stripDemo';
import {
  applyGuestPreview,
  clearGuestPreview,
  isGuestFingerprint,
  shouldOfferGuestPreview,
} from '../../database/seed/guestPreview';
import { pullCloudRecords } from '../../services/sync/pull';
import { signOutCloud } from '../../services/supabase/auth';
import { hapticSuccess } from '../../utils/haptics';
import { isLargeTransaction, playVaultChime } from '../../utils/vaultFeedback';
import { clearPinHash, storePinHash } from '../../services/security/pin';
import { clearVaultToken } from '../../services/security/vault';
import { secureRandomHex } from '../../services/security/secureRandom';
import { checkBackupPayload, resolveBackupInput, type BackupPayload } from '../../services/security/backup';
import { LocalFinanceDb } from '../../database/drivers/localDb';
import { bootstrapStorage, getStorageDriver } from '../../database/drivers/storageBootstrap';
import { FinanceRepository, bindRepository } from '../../database/repositories/financeRepository';
import { withSettingsDefaults } from '../../features/settings/lib/settingsDefaults';
import { setDisplayCurrencyPreference } from '../../utils/currency/money';
import { jalaliDayKey } from '../../utils/dates/jalali';
import type {
  Budget,
  BudgetCategory,
  CategoryId,
  FinancialAccount,
  MoneyGoal,
  RecurringTransaction,
  Transaction,
  UnknownSmsRecord,
  UserProfile,
  UserSettings,
} from '../../types/finance';
import { applyTransferLinks, detectTransfers } from '../../engine/transfer/detect';
import {
  groupManualTransfers,
  isTransferAccount,
  manualTransferPair,
  migrateManualTransfers,
  type ManualTransferInput,
} from '../../engine/transfer/manual';
import {
  compactSyncQueue,
  createQueueItem,
  enqueueSync,
  mergeFlushedQueue,
} from '../../services/sync/queue';
import { monthlyTotals } from '../../engine/insights/analytics';
import { findBalanceGaps, reconcileBankBalances, type BalanceGap } from '../../engine/reconcile/balanceGaps';
import { ruleFromCorrection } from '../../engine/category/engine';
import {
  ingestIncomingSms,
  latestSmsBalances,
  recomputeAccountBalancesFromSms,
  type IngestSmsOptions,
  type RawSmsPayload,
} from '../../features/sms/ingest';
import {
  checkpointPatchFromResult,
  runIncrementalSmsSync,
  type IncrementalSyncResult,
  type IncrementalSyncStatus,
} from '../../features/sms/import/incrementalSync';
import { syncVerifiedSendersToNative } from '../../features/sms/native/SmsModule';
import {
  addVerifiedSender,
  getVerifiedSenderStrings,
  noteDiscoveredSender,
  removeVerifiedSender,
  syncSelectedBankIdsFromConnections,
} from '../../features/sms/senders/verified';
import type { SenderVerificationMethod } from '../../types/finance';
import type { Cheque, ChequeStatus, InstallmentPlan, PersonalDebt } from '../../types/obligations';
import type { Challenge, ChallengeMark, ChallengeTemplateId } from '../../types/challenges';
import { challengeOutcome, challengeProgress, expiredChallenges } from '../../engine/challenges/challenges';
import { flushSyncQueue } from '../../services/sync/flush';
import { mergeCloudSections, pushSections, type SectionHashes } from '../../services/sync/sections';
import { getSupabase } from '../../services/supabase/client';
import { findCrossSourceCandidates, findCrossSourceDuplicate } from '../../engine/duplicate/crossSource';
import { canConfirmReviewInBatch, eligibleReviewAccounts } from '../../features/sms/review/reviewAccounts';
import { getMarketBundle } from '../../features/wealth/pricing/marketClient';
import { appendNetWorthPoint } from '../../features/wealth/migration/migrateAccounts';
import { revalueFromDetails } from '../../features/wealth/engine/portfolio';
import { refreshPricesFromHoldings } from '../../features/wealth/pricing/providers';
import {
  financialMonthTransactions,
  type MonthWindowInput,
} from '../../engine/insights/monthPeriod';
import { applyUserTheme } from '../../theme/runtime';
import { SCHEMA_VERSION } from '../../database/schema/snapshot';
import { attachCrashLogStorage } from '../../services/crash/crashLog';
import { applyCrashReporting } from '../../services/crash/crashReporting';

const NAV_STATE_KEY = 'mali.nav.state.v1';

let db: LocalFinanceDb | null = null;
let hydrating: Promise<void> | null = null;
let flushing: Promise<void> | null = null;

function requireDb(): LocalFinanceDb {
  if (!db) {
    throw new Error('Finance DB not initialized — call hydrate() first');
  }
  return db;
}

function pushVerifiedSendersToNative(settings: UserSettings) {
  void syncVerifiedSendersToNative(getVerifiedSenderStrings(settings));
}

function noteDiscoveredInSettings(settings: UserSettings, sender: string) {
  return noteDiscoveredSender(settings.discoveredSmsSenders, sender);
}

function relink(snapshot: FinanceSnapshot, transactions: Transaction[]): FinanceSnapshot {
  // Upgrade legacy paired rows whose original direction was overwritten as "internal".
  const legacyDirections = new Map<string, 'in' | 'out'>();
  for (const link of snapshot.transfers) {
    legacyDirections.set(link.outboundTransactionId, 'out');
    legacyDirections.set(link.inboundTransactionId, 'in');
  }
  const normalized = migrateManualTransfers(transactions.map(tx => {
    if (!tx.transferId || tx.direction !== 'internal') {
      return tx;
    }
    const direction =
      legacyDirections.get(tx.id) ??
      (tx.id.endsWith('_out') ? 'out' : tx.id.endsWith('_in') ? 'in' : undefined);
    return direction
      ? {
          ...tx,
          direction,
          type: direction === 'in' ? ('deposit' as const) : ('withdrawal' as const),
        }
      : { ...tx, needsReview: true, isConfirmed: false };
  }));
  const links = detectTransfers(normalized, snapshot.profile.id);
  return {
    ...snapshot,
    transactions: applyTransferLinks(normalized, links),
    transfers: links,
  };
}

function applyBalance(accounts: FinancialAccount[], tx: Transaction, affectAmount = true): FinancialAccount[] {
  return accounts.map(a => {
    if (a.id !== tx.accountId) {
      return a;
    }
    if (tx.balanceReconciliation || !affectAmount) {
      return { ...a, transactionCount: a.transactionCount + 1 };
    }
    let balanceRial = a.balanceRial;
    if (typeof tx.balanceAfterRial === 'number') {
      balanceRial = tx.balanceAfterRial;
    } else if (tx.direction === 'in') {
      balanceRial += tx.amountRial;
    } else if (tx.direction === 'out') {
      balanceRial -= tx.amountRial;
    }
    return { ...a, balanceRial, transactionCount: a.transactionCount + 1, updatedAt: tx.updatedAt };
  });
}

function reverseBalance(accounts: FinancialAccount[], tx: Transaction, affectAmount = true): FinancialAccount[] {
  return accounts.map(a => {
    if (a.id !== tx.accountId) {
      return a;
    }
    if (tx.balanceReconciliation || !affectAmount) {
      return { ...a, transactionCount: Math.max(0, a.transactionCount - 1) };
    }
    let balanceRial = a.balanceRial;
    if (tx.direction === 'in') {
      balanceRial -= tx.amountRial;
    } else if (tx.direction === 'out') {
      balanceRial += tx.amountRial;
    }
    return {
      ...a,
      balanceRial,
      transactionCount: Math.max(0, a.transactionCount - 1),
      updatedAt: new Date().toISOString(),
    };
  });
}

function hasSmsBalance(tx: Transaction): boolean {
  return tx.source === 'android_sms' && typeof tx.balanceAfterRial === 'number';
}

/**
 * Re-reads the bank-reported balance for just these accounts. Other accounts keep
 * their manual adjustments, as they would until their own next SMS.
 */
function recomputeSmsBalancesFor(
  accounts: FinancialAccount[],
  transactions: Transaction[],
  accountIds: string[],
): FinancialAccount[] {
  const ids = new Set(accountIds);
  const recomputed = recomputeAccountBalancesFromSms(
    accounts.filter(a => ids.has(a.id)),
    transactions,
  );
  const byId = new Map(recomputed.map(a => [a.id, a]));
  return accounts.map(a => byId.get(a.id) ?? a);
}

/**
 * Balances after removing `tx`. An SMS that carried the bank's balance is not undone by
 * its amount: the account falls back to the latest remaining SMS balance, and only when
 * none is left to the balance before that SMS.
 */
function balancesAfterRemoving(
  accounts: FinancialAccount[],
  tx: Transaction,
  remaining: Transaction[],
): FinancialAccount[] {
  const reversed = reverseBalance(accounts, tx);
  return hasSmsBalance(tx)
    ? recomputeSmsBalancesFor(reversed, remaining, [tx.accountId])
    : reversed;
}

/** Balances after `before` is edited into `after` (amount, direction or account changed). */
function balancesAfterEditing(
  accounts: FinancialAccount[],
  before: Transaction,
  after: Transaction,
  transactions: Transaction[],
): FinancialAccount[] {
  if (
    before.amountRial === after.amountRial &&
    before.direction === after.direction &&
    before.accountId === after.accountId
  ) {
    return accounts;
  }
  const moved = applyBalance(reverseBalance(accounts, before), after);
  return hasSmsBalance(before) || hasSmsBalance(after)
    ? recomputeSmsBalancesFor(moved, transactions, [before.accountId, after.accountId])
    : moved;
}

function changeTransferBalances(
  snapshot: FinanceSnapshot, remove: Transaction[], add: Transaction[],
): FinancialAccount[] {
  const observations = latestSmsBalances(snapshot.transactions);
  const affectsAmount = (tx: Transaction) =>
    Date.parse(tx.transactionDate) > (observations.get(tx.accountId)?.dateMs ?? -Infinity);
  const reversed = remove.reduce(
    (accounts, tx) => reverseBalance(accounts, tx, affectsAmount(tx)), snapshot.accounts,
  );
  return add.reduce((accounts, tx) => applyBalance(accounts, tx, affectsAmount(tx)), reversed);
}

function syncDisplayCurrency(settings: UserSettings) {
  const normalized = withSettingsDefaults(settings);
  setDisplayCurrencyPreference(normalized.displayCurrency ?? 'IRT');
}

/** In-memory SMS batch: mutate without MMKV stringify / Zustand fan-out each SMS. */
let smsBatchDepth = 0;
let smsBatchWorking: FinanceSnapshot | null = null;
let smsBatchSourceIds: Set<string> | null = null;

function isSmsBatching(): boolean {
  return smsBatchDepth > 0 && smsBatchWorking != null;
}

const ALERT_LOG_LIMIT = 400;
const USD_RATE_MAX_AGE_MS = 12 * 60 * 60 * 1000;

function liveSnapshot(get: () => FinanceState): FinanceSnapshot {
  return smsBatchWorking ?? get().snapshot;
}

function refreshBalanceCorrections(snapshot: FinanceSnapshot): FinanceSnapshot {
  if (!snapshot.transactions.some(tx => tx.balanceReconciliation)) {
    return snapshot;
  }
  const { effectiveAmounts } = reconcileBankBalances(snapshot.transactions);
  let { accounts, syncQueue } = snapshot;
  const now = new Date().toISOString();
  let changed = false;
  const transactions: Transaction[] = [];
  for (const tx of snapshot.transactions) {
    const effective = effectiveAmounts.get(tx.id);
    if (effective == null || effective === tx.amountRial) {
      transactions.push(tx);
      continue;
    }
    changed = true;
    if (effective === 0) {
      accounts = reverseBalance(accounts, tx);
      syncQueue = enqueueSync(syncQueue, createQueueItem('transactions', tx.id, 'delete', { id: tx.id }));
      continue;
    }
    const updated = { ...tx, amountRial: effective, updatedAt: now };
    transactions.push(updated);
    syncQueue = enqueueSync(syncQueue, createQueueItem('transactions', tx.id, 'upsert', updated));
  }
  return changed ? { ...snapshot, accounts, transactions, syncQueue } : snapshot;
}

/**
 * Full persist. During an SMS batch it also replaces the working copy, so a user action
 * taken mid-sync survives the batch's final write instead of being overwritten by it.
 */
function persistSet(
  set: (partial: Partial<FinanceState>) => void,
  snapshot: FinanceSnapshot,
  rememberPrevious = false,
) {
  if (snapshot.transactions !== useFinanceStore.getState().snapshot.transactions) {
    snapshot = refreshBalanceCorrections(snapshot);
  }
  if (rememberPrevious) {
    requireDb().replaceWithRestorePoint(snapshot);
  } else {
    requireDb().save(snapshot);
  }
  if (isSmsBatching()) {
    smsBatchWorking = snapshot;
  }
  syncDisplayCurrency(snapshot.settings);
  set({ snapshot });
}

function commitTransferRows(
  set: (partial: Partial<FinanceState>) => void,
  snapshot: FinanceSnapshot,
  before: Transaction[],
  after: Transaction[],
): boolean {
  const accounts = changeTransferBalances(snapshot, before, after);
  const affected = new Set([...before, ...after].map(tx => tx.accountId));
  if (accounts.some(account => affected.has(account.id) && !Number.isSafeInteger(account.balanceRial))) {
    return false;
  }
  const replaced = new Set(before.map(tx => tx.id));
  const transactions = [...after, ...snapshot.transactions.filter(tx => !replaced.has(tx.id))];
  const deleting = after.length === 0;
  const syncQueue = (deleting ? before : after).reduce((queue, tx) =>
    enqueueSync(queue, createQueueItem('transactions', tx.id, deleting ? 'delete' : 'upsert',
      deleting ? { id: tx.id } : tx)), snapshot.syncQueue);
  persistSet(set, { ...relink(snapshot, transactions), accounts, syncQueue });
  return true;
}

/** During batch: write working copy only. Outside: full persist. */
function commitSnapshot(set: (partial: Partial<FinanceState>) => void, snapshot: FinanceSnapshot) {
  if (isSmsBatching()) {
    smsBatchWorking = snapshot;
    return;
  }
  persistSet(set, snapshot);
}

function startSmsBatchInternal(get: () => FinanceState) {
  if (smsBatchDepth === 0) {
    const snap = get().snapshot;
    smsBatchWorking = snap;
    smsBatchSourceIds = new Set(
      snap.transactions.map(tx => tx.sourceSmsId).filter((id): id is string => Boolean(id)),
    );
  }
  smsBatchDepth += 1;
}

function finishSmsBatchInternal(
  set: (partial: Partial<FinanceState>) => void,
  _get: () => FinanceState,
) {
  smsBatchDepth = Math.max(0, smsBatchDepth - 1);
  if (smsBatchDepth > 0) {
    return;
  }
  const working = smsBatchWorking;
  smsBatchWorking = null;
  smsBatchSourceIds = null;
  if (!working) {
    return;
  }
  const linked = relink(working, working.transactions);
  persistSet(set, {
    ...linked,
    accounts: recomputeAccountBalancesFromSms(linked.accounts, linked.transactions),
  });
}

type BackupCommitResult = { ok: true } | { ok: false; error: string };
type TransferCommitResult =
  | { ok: true; transactionId: string }
  | { ok: false; error: 'amount' | 'account' | 'same-account' | 'date' | 'missing' };

interface FinanceState {
  snapshot: FinanceSnapshot;
  hydrated: boolean;
  /** Set when the encrypted store could not be opened; nothing is loaded or saved. */
  storageError: { code: string; detail?: string } | null;
  /** Ephemeral SMS sync UI state (not persisted). */
  smsSync: {
    status: IncrementalSyncStatus;
    mode: 'incremental' | null;
    message?: string;
    lastResult?: IncrementalSyncResult;
  };
  hydrate: () => Promise<void>;
  wipeAllData: () => Promise<void>;
  persist: () => void;
  toggleHideBalances: () => void;
  completeOnboarding: (showGuestPreview?: boolean) => void;
  /**
   * Returns false when a manual entry was not added because it duplicates an SMS
   * transaction; pass allowDuplicate after the user confirms it is a separate one.
   */
  addTransaction: (tx: Transaction, options?: { allowDuplicate?: boolean }) => boolean;
  saveManualTransfer: (draft: ManualTransferInput, transferId?: string) => TransferCommitResult;
  reconcileBalanceGap: (expected: BalanceGap) => string | null;
  deleteTransaction: (id: string) => Transaction[];
  restoreDeletedTransactions: (rows: Transaction[]) => boolean;
  updateTransaction: (id: string, patch: Partial<Transaction>) => void;
  confirmTransaction: (id: string) => void;
  confirmReviewBatch: (ids: string[]) => { count: number; undo: () => boolean };
  moveReviewedSms: (id: string, accountId: string) => (() => boolean) | undefined;
  recategorizeTransaction: (id: string, categoryId: CategoryId) => void;
  /** Moves every transaction from this merchant to the category; returns how many changed. */
  recategorizeMerchant: (merchant: string, categoryId: CategoryId) => number;
  updateSettings: (patch: Partial<UserSettings>) => void;
  updateProfile: (patch: Partial<UserProfile>) => void;
  upsertAccount: (account: FinancialAccount) => void;
  deleteAccount: (id: string) => void;
  upsertBudget: (budget: Budget, categories: BudgetCategory[]) => void;
  upsertGoal: (goal: MoneyGoal) => void;
  deleteGoal: (id: string) => void;
  contributeGoal: (id: string, amountRial: number) => void;
  /** Turns a goal's monthly automatic deposit on (amount) or off (undefined). */
  setGoalAutoDeposit: (id: string, amountRial: number | undefined) => void;
  /** Adds this month's automatic deposits that have not been added yet. */
  applyGoalAutoDeposits: () => void;
  upsertRecurring: (item: RecurringTransaction) => void;
  upsertInstallmentPlan: (plan: InstallmentPlan) => void;
  deleteInstallmentPlan: (id: string) => void;
  /** Records installment #index as paid today at the plan's amount. */
  markInstallmentPaid: (planId: string, index: number, transactionId?: string) => void;
  upsertCheque: (cheque: Cheque) => void;
  setChequeStatus: (id: string, status: ChequeStatus, transactionId?: string) => void;
  deleteCheque: (id: string) => void;
  startChallenge: (templateId: ChallengeTemplateId) => string;
  /** Marks one check-in slot; null clears it. Finishing the last slot closes the challenge. */
  markChallenge: (id: string, slotKey: string, mark: ChallengeMark | null) => void;
  endChallenge: (id: string, status: 'done' | 'quit') => void;
  /** Closes challenges whose time is up, so they don't stay «active» forever. */
  settleChallenges: () => void;
  upsertDebt: (debt: PersonalDebt) => void;
  settleDebt: (id: string, amountRial: number, transactionId?: string) => void;
  /**
   * Books a bank transaction as a loan: a new personal debt (out = lent, in = borrowed) or a
   * repayment of an open one. The card balance keeps the movement; spending and income don't.
   */
  linkTransactionToDebt: (txId: string, target: { person: string } | { debtId: string }) => void;
  unlinkTransactionDebt: (txId: string) => void;
  deleteDebt: (id: string) => void;
  recordAlerts: (keys: string[]) => void;
  /** Today's net-worth point, so the Vault chart grows a point a day. */
  touchNetWorth: () => void;
  /** Keeps settings.usdRateRial fresh (at most every 12 hours) for the Vault's dollar value. */
  refreshUsdRate: () => Promise<void>;
  deleteRecurring: (id: string) => void;
  ingestSms: (
    payload: RawSmsPayload,
    options?: IngestSmsOptions,
  ) => ReturnType<typeof ingestIncomingSms>;
  recomputeBalancesFromSms: () => void;
  beginSmsBatch: () => void;
  endSmsBatch: () => void;
  verifyBankSender: (input: {
    bankId: string;
    sender: string;
    method?: SenderVerificationMethod;
  }) => void;
  removeBankSender: (bankId: string, sender: string) => void;
  runIncrementalSmsSync: () => Promise<IncrementalSyncResult>;
  dismissUnknown: (id: string) => void;
  restoreUnknown: (item: UnknownSmsRecord) => void;
  clearUnknownSms: () => void;
  dismissFirstSmsWin: () => void;
  dismissGuestPreview: () => void;
  joinProWaitlist: () => void;
  dismissMoment: (id: string) => void;
  markMonthClosingSeen: (monthKey: string) => void;
  dismissFirstCalmNight: () => void;
  addCategoryRuleFromMerchant: (merchant: string, categoryId: CategoryId) => void;
  /** Undo support: put back the merchant's earlier rule, or remove the rule if there was none. */
  restoreMerchantRule: (
    merchant: string,
    previous: FinanceSnapshot['rules'][number] | undefined,
  ) => void;
  flushCloud: () => Promise<void>;
  backupRestorePointAvailable: boolean;
  importBackupJson: (raw: string, password?: string) => BackupCommitResult;
  restorePreparedBackup: (data: BackupPayload) => BackupCommitResult;
  undoBackupRestore: () => BackupCommitResult;
  refreshWealthPrices: () => Promise<number>;
  /** Queue every account and transaction for upload and resend every section document. */
  enqueueFullUpload: () => void;
  /** Last cloud sync outcome for the settings screens (not persisted). */
  cloudStatus: { lastError: string | null; signedIn: boolean | null };
  /** After sign-in: restore onto a fresh device, then upload everything. */
  completeCloudSignIn: () => Promise<void>;
  /** After sign-out: the next account that signs in gets a full upload of its own. */
  forgetCloudAccount: () => void;
  /** Adds cloud accounts and transactions missing on this device; never overwrites local rows. */
  restoreFromCloud: () => Promise<
    | { ok: true; addedTransactions: number; addedAccounts: number; skipped: number }
    | { ok: false; error: string }
  >;
}

export const useFinanceStore = create<FinanceState>((set, get) => ({
  snapshot: emptySnapshot(),
  hydrated: false,
  storageError: null,
  smsSync: { status: 'idle', mode: null },
  backupRestorePointAvailable: false,
  cloudStatus: { lastError: null, signedIn: null },
  hydrate: () => {
    if (get().hydrated) {
      return Promise.resolve();
    }
    // One in-flight hydrate per store instance (StrictMode double effects, retry taps).
    if (!hydrating) {
      hydrating = (async () => {
        let driver;
        try {
          driver = await bootstrapStorage();
        } catch (e) {
          // Do not continue with an empty snapshot — persisting it would wipe real data.
          const err = e as { code?: string; name?: string; message?: string };
          set({
            storageError: {
              code: err?.code ?? 'unknown',
              detail: `${err?.name ?? 'Error'}: ${err?.message ?? String(e)}`,
            },
          });
          return;
        }
        set({ storageError: null });
        attachCrashLogStorage(driver);
        db = new LocalFinanceDb(driver);
        bindRepository(new FinanceRepository(db));
        const loaded = db.hasSnapshot() ? db.load() : emptySnapshot();
        const migratedHash = loaded.settings.pinHash;
        const cleaned = stripSeededDemo({
          ...loaded,
          settings: withSettingsDefaults({
            ...emptySnapshot().settings,
            ...loaded.settings,
            pinHash: undefined,
          }),
        });
        const linked = relink(
          {
            ...cleaned,
            goals: cleaned.goals ?? [],
            installmentPlans: cleaned.installmentPlans ?? [],
            cheques: cleaned.cheques ?? [],
            debts: cleaned.debts ?? [],
            challenges: cleaned.challenges ?? [],
            recurring: cleaned.recurring ?? [],
            // Older builds kept every synced item and every edit; shrink that on load.
            syncQueue: compactSyncQueue(cleaned.syncQueue ?? []),
          },
          cleaned.transactions,
        );
        const withGuest =
          linked.settings.onboardingCompleted && shouldOfferGuestPreview(linked)
            ? applyGuestPreview(linked)
            : linked;
        if (migratedHash) {
          try {
            await storePinHash(migratedHash);
          } catch {
            set({
              storageError: {
                code: 'pin-migration',
                detail: 'PIN migration could not be persisted',
              },
            });
            return;
          }
        }
        persistSet(set, withGuest);
        applyUserTheme({
          theme: withGuest.settings.theme,
          accentId: withGuest.settings.accentId,
        });
        pushVerifiedSendersToNative(withGuest.settings);
        applyCrashReporting(Boolean(withGuest.settings.crashReportsEnabled));
        set({ hydrated: true, backupRestorePointAvailable: db.hasRestorePoint() });
      })().finally(() => {
        hydrating = null;
      });
    }
    return hydrating;
  },
  persist: () => {
    requireDb().save(liveSnapshot(get));
  },
  wipeAllData: async () => {
    try {
      await clearPinHash();
    } catch {
      // Keep wiping: the data matters more than a PIN record the reset settings no longer use.
    }
    await clearVaultToken();
    // The cloud session (refresh token) lives in the store being wiped.
    await signOutCloud();
    try {
      getStorageDriver().set(NAV_STATE_KEY, '');
    } catch {
      // nav storage optional before bootstrap edge cases
    }
    const fresh = emptySnapshot(get().snapshot.profile.id);
    requireDb().clearRestorePoint();
    persistSet(set, fresh);
    set({ backupRestorePointAvailable: false });
    applyUserTheme({ theme: fresh.settings.theme, accentId: fresh.settings.accentId });
  },
  toggleHideBalances: () => {
    const snapshot = liveSnapshot(get);
    persistSet(set, {
      ...snapshot,
      settings: { ...snapshot.settings, hideBalances: !snapshot.settings.hideBalances },
    });
  },
  completeOnboarding: (showGuestPreview = true) => {
    const current = liveSnapshot(get);
    const snapshot = showGuestPreview ? current : clearGuestPreview(current);
    let next: FinanceSnapshot = {
      ...snapshot,
      settings: {
        ...snapshot.settings,
        onboardingCompleted: true,
        guestPreviewDismissed: !showGuestPreview || snapshot.settings.guestPreviewDismissed,
      },
    };
    if (showGuestPreview && shouldOfferGuestPreview(next)) {
      next = applyGuestPreview(next);
    }
    persistSet(set, next);
  },
  addTransaction: (tx: Transaction, options) => {
    const snapshot = liveSnapshot(get);
    if (tx.manualTransferId) {
      return false;
    }
    if (!options?.allowDuplicate && findSmsDuplicateOf(snapshot.transactions, tx)) {
      return false;
    }
    const nextTxs = [tx, ...snapshot.transactions];
    if (tx.sourceSmsId && smsBatchSourceIds) {
      smsBatchSourceIds.add(tx.sourceSmsId);
    }
    if (isSmsBatching() && tx.source === 'android_sms') {
      // Defer transfer-link + authoritative balance recompute until endSmsBatch.
      // A manual entry made mid-sync takes the normal path so it shows up at once.
      commitSnapshot(set, {
        ...snapshot,
        transactions: nextTxs,
        accounts: applyBalance(snapshot.accounts, tx),
        syncQueue: enqueueSync(
          snapshot.syncQueue,
          createQueueItem('transactions', tx.id, 'upsert', tx),
        ),
      });
      return true;
    }
    const linked = relink(snapshot, nextTxs);
    const bumped = applyBalance(snapshot.accounts, tx);
    const accounts =
      tx.source === 'android_sms'
        ? recomputeAccountBalancesFromSms(bumped, linked.transactions)
        : bumped;
    persistSet(set, {
      ...linked,
      accounts,
      syncQueue: enqueueSync(
        snapshot.syncQueue,
        createQueueItem('transactions', tx.id, 'upsert', tx),
      ),
    });
    return true;
  },
  saveManualTransfer: (draft, existingId) => {
    const snapshot = liveSnapshot(get);
    const { sourceAccountId, destinationAccountId, amountRial, transactionDate, notes, merchant } = draft;
    if (!Number.isSafeInteger(amountRial) || amountRial <= 0) {
      return { ok: false, error: 'amount' };
    }
    if (sourceAccountId === destinationAccountId) {
      return { ok: false, error: 'same-account' };
    }
    const accountIds = new Set(snapshot.accounts.filter(isTransferAccount).map(account => account.id));
    if (!accountIds.has(sourceAccountId) || !accountIds.has(destinationAccountId)) {
      return { ok: false, error: 'account' };
    }
    const date = Date.parse(transactionDate);
    if (!Number.isFinite(date) || date > Date.now()) {
      return { ok: false, error: 'date' };
    }
    const before = existingId ? manualTransferPair(
      snapshot.transactions.filter(tx => tx.manualTransferId === existingId),
    ) : undefined;
    if (existingId && !before) {
      return { ok: false, error: 'missing' };
    }
    const pairId = existingId ?? `mt_${secureRandomHex(16)}`;
    const at = new Date().toISOString();
    const legs: Transaction[] = (['out', 'in'] as const).map((direction, index) => {
      const previous = before?.[index];
      const id = previous?.id ?? `tx_${pairId}_${direction}`;
      return {
        id,
        userId: snapshot.profile.id,
        accountId: direction === 'out' ? sourceAccountId : destinationAccountId,
        amountRial,
        currency: 'IRR',
        type: direction === 'out' ? 'withdrawal' : 'deposit',
        direction,
        transactionDate: new Date(date).toISOString(),
        categoryId: 'transfer',
        manualTransferId: pairId,
        transferId: pairId,
        source: 'manual',
        fingerprint: previous?.fingerprint ?? id,
        merchant: merchant?.trim() || undefined,
        notes: notes?.trim() || undefined,
        confidence: 1,
        isConfirmed: true,
        needsReview: false,
        createdAt: previous?.createdAt ?? at,
        updatedAt: at,
      };
    });
    if (!commitTransferRows(set, snapshot, before ?? [], legs)) {
      return { ok: false, error: 'amount' };
    }
    return { ok: true, transactionId: legs[0].id };
  },
  reconcileBalanceGap: expected => {
    const snapshot = liveSnapshot(get);
    const gap = findBalanceGaps(snapshot.transactions).find(
      item => item.accountId === expected.accountId &&
        item.fromTransactionId === expected.fromTransactionId &&
        item.toTransactionId === expected.toTransactionId &&
        item.gapRial === expected.gapRial,
    );
    if (!gap || !snapshot.accounts.some(account => account.id === gap.accountId)) {
      return null;
    }
    const at = new Date().toISOString();
    const id = `reconcile_${Date.now()}_${snapshot.transactions.length}_${gap.toTransactionId}`;
    const income = gap.gapRial > 0;
    return get().addTransaction({
      id,
      userId: snapshot.profile.id,
      accountId: gap.accountId,
      balanceReconciliation: {
        fromTransactionId: gap.fromTransactionId,
        toTransactionId: gap.toTransactionId,
      },
      type: income ? 'deposit' : 'purchase',
      direction: income ? 'in' : 'out',
      categoryId: income ? 'income' : 'other',
      amountRial: Math.abs(gap.gapRial),
      currency: 'IRR',
      transactionDate: gap.toDate,
      source: 'manual',
      fingerprint: id,
      confidence: 1,
      isConfirmed: true,
      needsReview: false,
      createdAt: at,
      updatedAt: at,
    }, { allowDuplicate: true }) ? id : null;
  },
  deleteTransaction: id => {
    const snapshot = liveSnapshot(get);
    const tx = snapshot.transactions.find(item => item.id === id);
    if (!tx) {
      return [];
    }
    if (tx.manualTransferId) {
      const deleted = snapshot.transactions.filter(item => item.manualTransferId === tx.manualTransferId);
      return commitTransferRows(set, snapshot, deleted, []) ? deleted : [];
    }
    const nextTxs = snapshot.transactions.filter(item => item.id !== id);
    persistSet(set, {
      ...relink(snapshot, nextTxs),
      accounts: balancesAfterRemoving(snapshot.accounts, tx, nextTxs),
      syncQueue: enqueueSync(snapshot.syncQueue, createQueueItem('transactions', id, 'delete', { id })),
    });
    return [tx];
  },
  restoreDeletedTransactions: rows => {
    const snapshot = liveSnapshot(get);
    if (rows.length === 1 && !rows[0].manualTransferId) {
      if (snapshot.transactions.some(tx => tx.id === rows[0].id)) {
        return false;
      }
      return get().addTransaction(rows[0], { allowDuplicate: true });
    }
    const pair = manualTransferPair(rows);
    if (!pair || !pair[0].manualTransferId || pair[0].manualTransferId !== pair[1].manualTransferId ||
      pair.some(tx => !snapshot.accounts.some(a => a.id === tx.accountId && isTransferAccount(a))) ||
      snapshot.transactions.some(tx => tx.manualTransferId === pair[0].manualTransferId ||
        pair.some(row => row.id === tx.id))) {
      return false;
    }
    return commitTransferRows(set, snapshot, [], pair);
  },
  updateTransaction: (id, patch) => {
    const snapshot = liveSnapshot(get);
    const before = snapshot.transactions.find(tx => tx.id === id);
    if (!before || before.manualTransferId) {
      return;
    }
    const changes = before.balanceReconciliation
      ? { categoryId: patch.categoryId ?? before.categoryId, notes: patch.notes ?? before.notes }
      : patch;
    const updated: Transaction = { ...before, ...changes, updatedAt: new Date().toISOString() };
    const transactions = snapshot.transactions.map(tx => (tx.id === id ? updated : tx));
    persistSet(set, {
      ...relink(snapshot, transactions),
      accounts: balancesAfterEditing(snapshot.accounts, before, updated, transactions),
      syncQueue: enqueueSync(
        snapshot.syncQueue,
        createQueueItem('transactions', id, 'upsert', updated),
      ),
    });
  },
  confirmTransaction: id => {
    get().updateTransaction(id, { isConfirmed: true, needsReview: false, confidence: 1 });
  },
  confirmReviewBatch: ids => {
    const selected = new Set(ids);
    const snapshot = liveSnapshot(get);
    const before = snapshot.transactions.filter(tx => selected.has(tx.id) && canConfirmReviewInBatch(snapshot.accounts, tx));
    const at = new Date().toISOString();
    const after = before.map(tx => ({ ...tx, isConfirmed: true, needsReview: false, confidence: 1, updatedAt: at }));
    const replace = (base: FinanceSnapshot, rows: Transaction[]) => {
      const byId = new Map(rows.map(tx => [tx.id, tx]));
      persistSet(set, {
        ...base,
        transactions: base.transactions.map(tx => byId.get(tx.id) ?? tx),
        syncQueue: rows.reduce((queue, tx) => enqueueSync(queue, createQueueItem('transactions', tx.id, 'upsert', tx)), base.syncQueue),
      });
    };
    if (after.length) replace(snapshot, after);
    return {
      count: after.length,
      undo: () => {
        const live = liveSnapshot(get);
        const byId = new Map(live.transactions.map(tx => [tx.id, tx]));
        if (!after.length || !after.every(tx => byId.get(tx.id) === tx)) return false;
        replace(live, before);
        return true;
      },
    };
  },
  moveReviewedSms: (id, accountId) => {
    const snapshot = liveSnapshot(get);
    const before = snapshot.transactions.find(tx => tx.id === id);
    if (!before || !eligibleReviewAccounts(snapshot.accounts, before).some(account => account.id === accountId)) {
      return undefined;
    }
    const linkedDebt = snapshot.debts.some(debt => debt.settlements.some(payment => payment.transactionId === id));
    if (before.manualTransferId || before.balanceReconciliation || before.debtId || linkedDebt) return undefined;
    const after = { ...before, accountId, smsAccountReviewed: true, updatedAt: new Date().toISOString() };
    const transactions = snapshot.transactions.map(tx => tx.id === id ? after : tx);
    const previousHasAnchor = transactions.some(tx => tx.accountId === before.accountId && hasSmsBalance(tx));
    if (hasSmsBalance(before) && !previousHasAnchor && !before.accountId.startsWith('acc_sms_')) {
      return undefined;
    }
    let accounts = balancesAfterEditing(snapshot.accounts, before, after, transactions);
    if (hasSmsBalance(before) && !previousHasAnchor) {
      const remainingBalance = transactions
        .filter(tx => tx.accountId === before.accountId && !tx.balanceReconciliation)
        .reduce((balance, tx) => balance + (tx.direction === 'in' ? tx.amountRial : tx.direction === 'out' ? -tx.amountRial : 0), 0);
      accounts = accounts.map(account => account.id === before.accountId ? { ...account, balanceRial: remainingBalance } : account);
    }
    persistSet(set, {
      ...relink(snapshot, transactions),
      accounts,
      syncQueue: enqueueSync(snapshot.syncQueue, createQueueItem('transactions', id, 'upsert', after)),
    });
    const committed = liveSnapshot(get);
    const moved = committed.transactions.find(tx => tx.id === id);
    const affected = new Set([before.accountId, after.accountId]);
    const afterAccounts = new Map(committed.accounts.filter(account => affected.has(account.id)).map(account => [account.id, account]));
    const beforeAccounts = new Map(snapshot.accounts.filter(account => affected.has(account.id)).map(account => [account.id, account]));
    return () => {
      const live = liveSnapshot(get);
      if (live.transactions.find(tx => tx.id === id) !== moved ||
          ![...afterAccounts].every(([key, account]) => live.accounts.find(row => row.id === key) === account)) {
        return false;
      }
      persistSet(set, {
        ...relink(live, live.transactions.map(tx => tx.id === id ? before : tx)),
        accounts: live.accounts.map(account => beforeAccounts.get(account.id) ?? account),
        syncQueue: enqueueSync(live.syncQueue, createQueueItem('transactions', id, 'upsert', before)),
      });
      return true;
    };
  },
  recategorizeMerchant: (merchant, categoryId) => {
    const key = merchant.trim().toLowerCase();
    const snapshot = liveSnapshot(get);
    let changed = 0;
    const transactions = snapshot.transactions.map(tx => {
      if (tx.manualTransferId || tx.merchant?.trim().toLowerCase() !== key || tx.categoryId === categoryId) {
        return tx;
      }
      changed += 1;
      return { ...tx, categoryId, needsReview: false, updatedAt: new Date().toISOString() };
    });
    if (changed > 0) {
      persistSet(set, { ...snapshot, transactions });
    }
    return changed;
  },
  recategorizeTransaction: (id, categoryId) => {
    const snapshot = liveSnapshot(get);
    const tx = snapshot.transactions.find(item => item.id === id);
    if (tx?.manualTransferId) {
      return;
    }
    get().updateTransaction(id, {
      categoryId,
      isConfirmed: true,
      needsReview: false,
      confidence: 1,
    });
    if (tx?.merchant) {
      get().addCategoryRuleFromMerchant(tx.merchant, categoryId);
    }
  },
  updateSettings: patch => {
    const snapshot = liveSnapshot(get);
    const settings = withSettingsDefaults({ ...snapshot.settings, ...patch });
    persistSet(set, { ...snapshot, settings });
    if (patch.crashReportsEnabled !== undefined) {
      applyCrashReporting(patch.crashReportsEnabled);
    }
    if (patch.bankConnections != null || patch.selectedBankIds != null) {
      pushVerifiedSendersToNative(settings);
    }
  },
  verifyBankSender: ({ bankId, sender, method = 'user_selected_sms' }) => {
    const snapshot = liveSnapshot(get);
    const connections = addVerifiedSender(
      snapshot.settings.bankConnections ?? [],
      bankId,
      sender,
      method,
    );
    const settings = withSettingsDefaults({
      ...snapshot.settings,
      bankConnections: connections,
      selectedBankIds: syncSelectedBankIdsFromConnections(connections),
      smsProcessingEnabled: true,
    });
    const cleared = clearGuestPreview({ ...snapshot, settings });
    persistSet(set, cleared);
    pushVerifiedSendersToNative(settings);
  },
  removeBankSender: (bankId, sender) => {
    const snapshot = liveSnapshot(get);
    const connections = removeVerifiedSender(
      snapshot.settings.bankConnections ?? [],
      bankId,
      sender,
    );
    const settings = withSettingsDefaults({
      ...snapshot.settings,
      bankConnections: connections,
      selectedBankIds: syncSelectedBankIdsFromConnections(connections),
    });
    persistSet(set, { ...snapshot, settings });
    pushVerifiedSendersToNative(settings);
  },
  updateProfile: patch => {
    const snapshot = liveSnapshot(get);
    persistSet(set, { ...snapshot, profile: { ...snapshot.profile, ...patch } });
  },
  upsertAccount: account => {
    const snapshot = liveSnapshot(get);
    const valued = revalueFromDetails(account);
    const history = [...(valued.valueHistory ?? [])];
    const last = history[history.length - 1];
    if (!last || last.valueRial !== valued.balanceRial) {
      history.push({
        date: new Date().toISOString(),
        valueRial: valued.balanceRial,
        source: valued.priceSource ?? 'manual',
      });
    }
    const nextAccount = {
      ...valued,
      valueHistory: history.length > 120 ? history.slice(history.length - 120) : history,
      updatedAt: new Date().toISOString(),
    };
    const nextAccounts = [...snapshot.accounts.filter(a => a.id !== nextAccount.id), nextAccount];
    if (isSmsBatching()) {
      commitSnapshot(set, {
        ...snapshot,
        accounts: nextAccounts,
        syncQueue: enqueueSync(
          snapshot.syncQueue,
          createQueueItem('financial_accounts', nextAccount.id, 'upsert', nextAccount),
        ),
      });
      return;
    }
    const withHistory = appendNetWorthPoint({ ...snapshot, accounts: nextAccounts });
    persistSet(set, {
      ...withHistory,
      syncQueue: enqueueSync(
        snapshot.syncQueue,
        createQueueItem('financial_accounts', nextAccount.id, 'upsert', nextAccount),
      ),
    });
  },
  deleteAccount: id => {
    const snapshot = liveSnapshot(get);
    const nextAccounts = snapshot.accounts.filter(a => a.id !== id);
    const withHistory = appendNetWorthPoint({ ...snapshot, accounts: nextAccounts });
    persistSet(set, {
      ...withHistory,
      syncQueue: enqueueSync(
        snapshot.syncQueue,
        createQueueItem('financial_accounts', id, 'delete', { id }),
      ),
    });
  },
  upsertBudget: (budget, categories) => {
    const snapshot = liveSnapshot(get);
    persistSet(set, {
      ...snapshot,
      budgets: [...snapshot.budgets.filter(b => b.id !== budget.id), budget],
      budgetCategories: [
        ...snapshot.budgetCategories.filter(c => c.budgetId !== budget.id),
        ...categories,
      ],
    });
  },
  upsertGoal: goal => {
    const snapshot = liveSnapshot(get);
    persistSet(set, {
      ...snapshot,
      goals: [...snapshot.goals.filter(g => g.id !== goal.id), goal],
    });
  },
  deleteGoal: id => {
    const snapshot = liveSnapshot(get);
    persistSet(set, { ...snapshot, goals: snapshot.goals.filter(g => g.id !== id) });
  },
  contributeGoal: (id, amountRial) => {
    const snapshot = liveSnapshot(get);
    persistSet(set, {
      ...snapshot,
      goals: snapshot.goals.map(g =>
        g.id === id
          ? {
              ...g,
              savedRial: g.savedRial + amountRial,
              deposits: [...(g.deposits ?? []), { at: new Date().toISOString(), rial: amountRial }].slice(-120),
              updatedAt: new Date().toISOString(),
            }
          : g,
      ),
    });
  },
  setGoalAutoDeposit: (id, amountRial) => {
    const snapshot = liveSnapshot(get);
    persistSet(set, {
      ...snapshot,
      goals: snapshot.goals.map(g =>
        g.id === id
          ? {
              ...g,
              autoMonthlyRial: amountRial && amountRial > 0 ? amountRial : undefined,
              // Turning it on this month counts as this month: the first deposit lands next month.
              autoLastMonth: amountRial ? jalaliDayKey(new Date()).slice(0, 7) : g.autoLastMonth,
              updatedAt: new Date().toISOString(),
            }
          : g,
      ),
    });
  },
  applyGoalAutoDeposits: () => {
    const snapshot = liveSnapshot(get);
    const month = jalaliDayKey(new Date()).slice(0, 7);
    let changed = false;
    const goals = snapshot.goals.map(g => {
      if (!g.autoMonthlyRial || g.autoLastMonth === month || g.savedRial >= g.targetRial) {
        return g;
      }
      changed = true;
      const rial = Math.min(g.autoMonthlyRial, g.targetRial - g.savedRial);
      const at = new Date().toISOString();
      return {
        ...g,
        savedRial: g.savedRial + rial,
        deposits: [...(g.deposits ?? []), { at, rial, auto: true }].slice(-120),
        autoLastMonth: month,
        updatedAt: at,
      };
    });
    if (changed) {
      persistSet(set, { ...snapshot, goals });
    }
  },
  upsertInstallmentPlan: plan => {
    const snapshot = liveSnapshot(get);
    persistSet(set, {
      ...snapshot,
      installmentPlans: [...snapshot.installmentPlans.filter(p => p.id !== plan.id), plan],
    });
  },
  deleteInstallmentPlan: id => {
    const snapshot = liveSnapshot(get);
    persistSet(set, {
      ...snapshot,
      installmentPlans: snapshot.installmentPlans.filter(p => p.id !== id),
    });
  },
  markInstallmentPaid: (planId, index, transactionId) => {
    const snapshot = liveSnapshot(get);
    const now = new Date().toISOString();
    persistSet(set, {
      ...snapshot,
      installmentPlans: snapshot.installmentPlans.map(p =>
        p.id !== planId || p.payments.some(pay => pay.index === index)
          ? p
          : {
              ...p,
              payments: [
                ...p.payments,
                { index, paidAt: now, amountRial: p.installmentRial, transactionId },
              ],
              updatedAt: now,
            },
      ),
    });
  },
  upsertCheque: cheque => {
    const snapshot = liveSnapshot(get);
    persistSet(set, {
      ...snapshot,
      cheques: [...snapshot.cheques.filter(c => c.id !== cheque.id), cheque],
    });
  },
  setChequeStatus: (id, status, transactionId) => {
    const snapshot = liveSnapshot(get);
    const now = new Date().toISOString();
    persistSet(set, {
      ...snapshot,
      cheques: snapshot.cheques.map(c =>
        c.id === id
          ? {
              ...c,
              status,
              statusAt: now,
              updatedAt: now,
              transactionId: transactionId ?? c.transactionId,
            }
          : c,
      ),
    });
  },
  startChallenge: templateId => {
    const snapshot = liveSnapshot(get);
    const at = new Date().toISOString();
    const id = `chal_${Date.now()}`;
    const challenge: Challenge = { id, templateId, startedAt: at, status: 'active', marks: {}, createdAt: at, updatedAt: at };
    persistSet(set, { ...snapshot, challenges: [...(snapshot.challenges ?? []), challenge] });
    return id;
  },
  markChallenge: (id, slotKey, mark) => {
    const snapshot = liveSnapshot(get);
    const at = new Date().toISOString();
    persistSet(set, {
      ...snapshot,
      challenges: (snapshot.challenges ?? []).map(c => {
        if (c.id !== id) {
          return c;
        }
        const marks = { ...c.marks };
        if (mark) {
          marks[slotKey] = mark;
        } else {
          delete marks[slotKey];
        }
        const next = { ...c, marks, updatedAt: at };
        const progress = challengeProgress(next, new Date());
        const lastKey = progress.slots[progress.slots.length - 1]?.key;
        return c.status === 'active' && lastKey && marks[lastKey] ? { ...next, status: challengeOutcome(next, new Date()), endedAt: at } : next;
      }),
    });
  },
  endChallenge: (id, status) => {
    const snapshot = liveSnapshot(get);
    const at = new Date().toISOString();
    persistSet(set, {
      ...snapshot,
      challenges: (snapshot.challenges ?? []).map(c => (c.id === id ? { ...c, status, endedAt: at, updatedAt: at } : c)),
    });
  },
  settleChallenges: () => {
    const snapshot = liveSnapshot(get);
    const now = new Date();
    const expired = new Set(expiredChallenges(snapshot.challenges ?? [], now).map(c => c.id));
    if (!expired.size) {
      return;
    }
    const at = now.toISOString();
    persistSet(set, {
      ...snapshot,
      challenges: (snapshot.challenges ?? []).map(c =>
        expired.has(c.id) ? { ...c, status: challengeOutcome(c, now), endedAt: at, updatedAt: at } : c,
      ),
    });
  },
  deleteCheque: id => {
    const snapshot = liveSnapshot(get);
    persistSet(set, { ...snapshot, cheques: snapshot.cheques.filter(c => c.id !== id) });
  },
  upsertDebt: debt => {
    const snapshot = liveSnapshot(get);
    persistSet(set, {
      ...snapshot,
      debts: [...snapshot.debts.filter(d => d.id !== debt.id), debt],
    });
  },
  settleDebt: (id, amountRial, transactionId) => {
    const snapshot = liveSnapshot(get);
    const now = new Date().toISOString();
    persistSet(set, {
      ...snapshot,
      debts: snapshot.debts.map(d =>
        d.id === id
          ? {
              ...d,
              settlements: [
                ...d.settlements,
                { id: `stl_${Date.now().toString(36)}`, amountRial, date: now, transactionId },
              ],
              updatedAt: now,
            }
          : d,
      ),
    });
  },
  linkTransactionToDebt: (txId, target) => {
    const snapshot = liveSnapshot(get);
    const tx = snapshot.transactions.find(t => t.id === txId);
    if (!tx || tx.debtId || tx.manualTransferId || (tx.direction !== 'in' && tx.direction !== 'out')) {
      return;
    }
    const now = new Date().toISOString();
    let debts = snapshot.debts;
    let debtId: string;
    if ('debtId' in target) {
      const debt = debts.find(d => d.id === target.debtId);
      if (!debt) {
        return;
      }
      debtId = debt.id;
      const remaining = Math.max(
        0,
        debt.amountRial - debt.settlements.reduce((sum, s) => sum + s.amountRial, 0),
      );
      debts = debts.map(d =>
        d.id === debtId
          ? {
              ...d,
              settlements: [
                ...d.settlements,
                {
                  id: `stl_${Date.now().toString(36)}`,
                  amountRial: Math.min(remaining, tx.amountRial),
                  date: tx.transactionDate,
                  transactionId: tx.id,
                },
              ],
              updatedAt: now,
            }
          : d,
      );
    } else {
      debtId = `debt_${Date.now().toString(36)}`;
      debts = [
        ...debts,
        {
          id: debtId,
          person: target.person.trim(),
          direction: tx.direction === 'out' ? 'lent' : 'borrowed',
          amountRial: tx.amountRial,
          date: tx.transactionDate,
          note: tx.merchant,
          settlements: [],
          createdAt: now,
          updatedAt: now,
        },
      ];
    }
    persistSet(set, {
      ...snapshot,
      debts,
      transactions: snapshot.transactions.map(t =>
        t.id === txId ? { ...t, debtId, updatedAt: now } : t,
      ),
    });
  },
  unlinkTransactionDebt: txId => {
    const snapshot = liveSnapshot(get);
    const tx = snapshot.transactions.find(t => t.id === txId);
    if (!tx?.debtId) {
      return;
    }
    const now = new Date().toISOString();
    persistSet(set, {
      ...snapshot,
      // A debt this transaction created goes with it; a repayment is taken off its debt.
      debts: snapshot.debts
        .filter(
          d =>
            !(
              d.id === tx.debtId &&
              d.date === tx.transactionDate &&
              d.amountRial === tx.amountRial &&
              d.settlements.length === 0
            ),
        )
        .map(d =>
          d.id === tx.debtId
            ? {
                ...d,
                settlements: d.settlements.filter(s => s.transactionId !== txId),
                updatedAt: now,
              }
            : d,
        ),
      transactions: snapshot.transactions.map(t =>
        t.id === txId ? { ...t, debtId: undefined, updatedAt: now } : t,
      ),
    });
  },
  refreshUsdRate: async () => {
    const { usdRateAt } = liveSnapshot(get).settings;
    if (usdRateAt && Date.now() - Date.parse(usdRateAt) < USD_RATE_MAX_AGE_MS) {
      return;
    }
    try {
      const usd = (await getMarketBundle()).quotes.usd;
      if (usd && usd > 0) {
        get().updateSettings({ usdRateRial: usd, usdRateAt: new Date().toISOString() });
      }
    } catch {
      // Offline: keep the last rate.
    }
  },
  touchNetWorth: () => {
    // A Fast Refresh can remount the navigator before the reloaded store has hydrated.
    if (!get().hydrated) {
      return;
    }
    persistSet(set, appendNetWorthPoint(liveSnapshot(get)));
  },
  recordAlerts: keys => {
    if (keys.length === 0) {
      return;
    }
    const snapshot = liveSnapshot(get);
    const log = [...(snapshot.alertLog ?? []).filter(k => !keys.includes(k)), ...keys];
    persistSet(set, { ...snapshot, alertLog: log.slice(-ALERT_LOG_LIMIT) });
  },
  deleteDebt: id => {
    const snapshot = liveSnapshot(get);
    persistSet(set, {
      ...snapshot,
      debts: snapshot.debts.filter(d => d.id !== id),
      // Its transactions count as ordinary spending or income again.
      transactions: snapshot.transactions.map(t =>
        t.debtId === id ? { ...t, debtId: undefined } : t,
      ),
    });
  },
  upsertRecurring: item => {
    const snapshot = liveSnapshot(get);
    persistSet(set, {
      ...snapshot,
      recurring: [...snapshot.recurring.filter(r => r.id !== item.id), item],
    });
  },
  deleteRecurring: id => {
    const snapshot = liveSnapshot(get);
    persistSet(set, { ...snapshot, recurring: snapshot.recurring.filter(r => r.id !== id) });
  },
  ingestSms: (payload, options) => {
    let snapshot = liveSnapshot(get);
    if (snapshot.settings.guestPreviewActive) {
      snapshot = clearGuestPreview(snapshot);
      commitSnapshot(set, snapshot);
    }
    const hadSms = snapshot.transactions.some(tx => tx.source === 'android_sms');
    const result = ingestIncomingSms(snapshot, payload, {
      ...options,
      sourceSmsIdIndex: smsBatchSourceIds ?? undefined,
    });
    if (result.kind === 'ignored') {
      if (result.discoveredSender && !isSmsBatching()) {
        const discovered = noteDiscoveredInSettings(snapshot.settings, result.discoveredSender);
        if (discovered !== snapshot.settings.discoveredSmsSenders) {
          persistSet(set, {
            ...snapshot,
            settings: { ...snapshot.settings, discoveredSmsSenders: discovered },
          });
        }
      }
      return result;
    }
    if (result.kind === 'duplicate' || result.kind === 'non_transactional') {
      return result;
    }
    if (result.kind === 'updated' && result.transaction) {
      const { id, transactionDate } = result.transaction;
      if (!isSmsBatching()) {
        get().updateTransaction(id, { transactionDate });
        return result;
      }
      // In a batch: patch the working copy only (no per-SMS disk write).
      const live = liveSnapshot(get);
      const target = live.transactions.find(tx => tx.id === id);
      if (target) {
        const patched = { ...target, transactionDate, updatedAt: new Date().toISOString() };
        commitSnapshot(set, {
          ...live,
          transactions: live.transactions.map(tx => (tx.id === id ? patched : tx)),
          syncQueue: enqueueSync(
            live.syncQueue,
            createQueueItem('transactions', id, 'upsert', patched),
          ),
        });
      }
      return result;
    }
    if (result.kind === 'unknown' && result.unknown) {
      const unk = result.unknown;
      const exists = snapshot.unknownSms.some(u => {
        if (unk.sourceSmsId && u.sourceSmsId) {
          return u.sourceSmsId === unk.sourceSmsId;
        }
        return u.patternHash === unk.patternHash;
      });
      if (exists) {
        return result;
      }
      if (unk.sourceSmsId && smsBatchSourceIds) {
        smsBatchSourceIds.add(unk.sourceSmsId);
      }
      const unknownSms = [unk, ...snapshot.unknownSms].slice(0, 500);
      commitSnapshot(set, { ...snapshot, unknownSms });
      return result;
    }
    if (result.account) {
      get().upsertAccount(result.account);
    }
    if (result.transaction) {
      const live = liveSnapshot(get);
      const hit = findCrossSourceDuplicate(live.transactions, result.transaction);
      if (hit && hit.source === 'manual') {
        const merged: Transaction = {
          ...hit,
          ...result.transaction,
          id: hit.id,
          createdAt: hit.createdAt,
          mergedFromId: hit.id,
        };
        const without = live.transactions.filter(item => item.id !== hit.id);
        if (merged.sourceSmsId && smsBatchSourceIds) {
          smsBatchSourceIds.add(merged.sourceSmsId);
        }
        if (isSmsBatching()) {
          commitSnapshot(set, {
            ...live,
            transactions: [merged, ...without],
            accounts: applyBalance(reverseBalance(live.accounts, hit), merged),
            settings: hadSms
              ? live.settings
              : { ...live.settings, firstSmsWinReady: true, firstSmsWinDismissed: false },
          });
          return { ...result, kind: 'merged', transaction: merged };
        }
        const linked = relink(live, [merged, ...without]);
        const accounts = applyBalance(reverseBalance(live.accounts, hit), merged);
        persistSet(set, {
          ...linked,
          accounts: hasSmsBalance(merged)
            ? recomputeSmsBalancesFor(accounts, linked.transactions, [merged.accountId])
            : accounts,
          settings: hadSms
            ? live.settings
            : { ...live.settings, firstSmsWinReady: true, firstSmsWinDismissed: false },
        });
        if (!isSmsBatching()) {
          hapticSuccess();
        }
        return { ...result, kind: 'merged', transaction: merged };
      }
      get().addTransaction(result.transaction);
      if (isLargeTransaction(result.transaction.amountRial)) {
        playVaultChime(liveSnapshot(get).settings.moneySoundEnabled !== false);
      }
      if (!hadSms) {
        const after = liveSnapshot(get);
        commitSnapshot(set, {
          ...after,
          settings: { ...after.settings, firstSmsWinReady: true, firstSmsWinDismissed: false },
        });
      }
      if (!isSmsBatching()) {
        hapticSuccess();
      }
    }
    return result;
  },
  recomputeBalancesFromSms: () => {
    const live = liveSnapshot(get);
    commitSnapshot(set, {
      ...live,
      accounts: recomputeAccountBalancesFromSms(live.accounts, live.transactions),
    });
  },
  beginSmsBatch: () => {
    startSmsBatchInternal(get);
  },
  endSmsBatch: () => {
    finishSmsBatchInternal(set, get);
  },
  runIncrementalSmsSync: async () => {
    const settings = get().snapshot.settings;
    set({
      smsSync: {
        status: 'scanning',
        mode: 'incremental',
        message: 'در حال بروزرسانی تراکنش‌ها...',
      },
    });
    startSmsBatchInternal(get);
    let result: IncrementalSyncResult;
    try {
      result = await runIncrementalSmsSync({
        checkpoint: {
          lastSuccessfulSmsSyncAt: settings.lastSuccessfulSmsSyncAt,
          lastSuccessfulSmsSyncSmsDate: settings.lastSuccessfulSmsSyncSmsDate,
          lastSuccessfulSmsSyncSmsId: settings.lastSuccessfulSmsSyncSmsId,
          lastImportedTimestamp: settings.lastImportedTimestamp,
          lastHistoricalImportAt: settings.lastHistoricalImportAt,
        },
        smsProcessingEnabled: settings.smsProcessingEnabled,
        verifiedSenders: getVerifiedSenderStrings(settings),
        ingest: (payload, options) => get().ingestSms(payload, options),
        onProgress: partial => {
          if (partial.status === 'scanning' && (partial.scannedCount ?? 0) % 100 === 0) {
            set({
              smsSync: {
                status: 'scanning',
                mode: 'incremental',
                message: 'در حال بروزرسانی تراکنش‌ها...',
              },
            });
          }
        },
      });
    } finally {
      finishSmsBatchInternal(set, get);
    }

    const patch = checkpointPatchFromResult(result);
    if (patch) {
      get().updateSettings({ ...patch, lastSmsScanFailure: undefined });
    } else if (result.status === 'error' || result.skipReason === 'permission') {
      get().updateSettings({ lastSmsScanFailure: result.skipReason === 'permission' ? 'permission' : 'error' });
    }

    // Balances already recomputed in endSmsBatch; keep call for safety if batch was empty
    if (result.status === 'completed' && result.createdCount > 0) {
      // no-op — endSmsBatch already ran recompute
    }

    if (result.status === 'completed') {
      set({
        smsSync: {
          status: 'completed',
          mode: 'incremental',
          message:
            result.scannedCount > 0
              ? `اسکن: ${result.scannedCount} · تراکنش: ${result.createdCount} · ناشناس: ${result.unknownCount} · تکراری: ${result.duplicateCount}`
              : 'تراکنش‌ها بروزرسانی شد',
          lastResult: result,
        },
      });
      // Clear lightweight banner after a short delay
      setTimeout(() => {
        const cur = get().smsSync;
        if (cur.status === 'completed') {
          set({ smsSync: { status: 'idle', mode: null, lastResult: cur.lastResult } });
        }
      }, 2200);
    } else if (result.status === 'skipped') {
      set({
        smsSync: {
          status: 'idle',
          mode: null,
          lastResult: result,
        },
      });
    } else {
      set({
        smsSync: {
          status: 'error',
          mode: 'incremental',
          message: 'بروزرسانی پیامک ناموفق بود',
          lastResult: result,
        },
      });
      setTimeout(() => {
        const cur = get().smsSync;
        if (cur.status === 'error') {
          set({ smsSync: { status: 'idle', mode: null, lastResult: cur.lastResult } });
        }
      }, 2800);
    }

    return result;
  },
  dismissUnknown: id => {
    const snapshot = liveSnapshot(get);
    persistSet(set, { ...snapshot, unknownSms: snapshot.unknownSms.filter(u => u.id !== id) });
  },
  restoreUnknown: item => {
    const snapshot = liveSnapshot(get);
    if (!snapshot.unknownSms.some(row => row.id === item.id)) {
      persistSet(set, { ...snapshot, unknownSms: [item, ...snapshot.unknownSms] });
    }
  },
  clearUnknownSms: () => {
    const snapshot = liveSnapshot(get);
    persistSet(set, { ...snapshot, unknownSms: [] });
  },
  dismissFirstSmsWin: () => {
    const snapshot = liveSnapshot(get);
    persistSet(set, {
      ...snapshot,
      settings: { ...snapshot.settings, firstSmsWinDismissed: true, firstSmsWinReady: false },
    });
  },
  dismissGuestPreview: () => {
    const snapshot = liveSnapshot(get);
    persistSet(set, clearGuestPreview(snapshot));
  },
  joinProWaitlist: () => {
    const snapshot = liveSnapshot(get);
    persistSet(set, {
      ...snapshot,
      settings: { ...snapshot.settings, proWaitlistJoined: true },
    });
  },
  dismissMoment: id => {
    const snapshot = liveSnapshot(get);
    const prev = snapshot.settings.dismissedMomentIds ?? [];
    if (prev.includes(id)) {
      return;
    }
    persistSet(set, {
      ...snapshot,
      settings: { ...snapshot.settings, dismissedMomentIds: [...prev, id] },
    });
  },
  markMonthClosingSeen: monthKey => {
    const snapshot = liveSnapshot(get);
    persistSet(set, {
      ...snapshot,
      settings: { ...snapshot.settings, lastMonthClosingKey: monthKey },
    });
  },
  dismissFirstCalmNight: () => {
    const snapshot = liveSnapshot(get);
    persistSet(set, {
      ...snapshot,
      settings: { ...snapshot.settings, firstCalmNightDismissed: true },
    });
  },
  addCategoryRuleFromMerchant: (merchant, categoryId) => {
    const snapshot = liveSnapshot(get);
    persistSet(set, {
      ...snapshot,
      // One rule per merchant: a later correction replaces the earlier one instead of piling up.
      rules: [
        ...snapshot.rules.filter(r => r.matcher !== merchant.trim()),
        ruleFromCorrection(snapshot.profile.id, merchant, categoryId),
      ],
    });
  },
  restoreMerchantRule: (merchant, previous) => {
    const snapshot = liveSnapshot(get);
    const others = snapshot.rules.filter(r => r.matcher !== merchant.trim());
    persistSet(set, { ...snapshot, rules: previous ? [...others, previous] : others });
  },
  flushCloud: () => {
    // Interval, foreground and the settings button can overlap; share one flush.
    if (!flushing) {
      flushing = (async () => {
        const client = getSupabase();
        if (!client) {
          return;
        }
        const { data } = await client.auth.getSession();
        const userId = data.session?.user.id;
        if (!userId) {
          set({ cloudStatus: { lastError: null, signedIn: false } });
          return;
        }
        // First flush for this cloud account on this device (fresh sign-in, a sign-in link
        // handled by an older build, another account): everything already here goes up once.
        if (liveSnapshot(get).settings.cloudUserId !== userId) {
          get().enqueueFullUpload();
          const queued = liveSnapshot(get);
          persistSet(set, {
            ...queued,
            settings: withSettingsDefaults({ ...queued.settings, cloudUserId: userId }),
          });
        }
        const sent = liveSnapshot(get).syncQueue;
        const { queue: flushed, ran } =
          sent.length > 0
            ? await flushSyncQueue(sent, { accounts: liveSnapshot(get).accounts })
            : { queue: sent, ran: true };
        if (!ran) {
          // The stored session was rejected (expired or revoked): show it as signed out.
          set({ cloudStatus: { lastError: null, signedIn: false } });
          return;
        }
        const pushed = await pushSections(
          client,
          userId,
          liveSnapshot(get),
          (liveSnapshot(get).settings.cloudSectionHashes ?? {}) as SectionHashes,
        );
        // Re-read after the awaits: edits made during the upload must not be overwritten.
        const live = liveSnapshot(get);
        const queue = mergeFlushedQueue(live.syncQueue, sent, flushed);
        const failed = queue.find(item => item.status === 'failed');
        persistSet(set, {
          ...live,
          syncQueue: queue,
          settings: withSettingsDefaults({
            ...live.settings,
            cloudSectionHashes: pushed.hashes,
            lastCloudFlushAt:
              !failed && !pushed.error ? new Date().toISOString() : live.settings.lastCloudFlushAt,
          }),
        });
        set({
          cloudStatus: { lastError: pushed.error ?? failed?.lastError ?? null, signedIn: true },
        });
      })()
        .catch(err => {
          set({
            cloudStatus: {
              lastError: err instanceof Error ? err.message : 'sync-failed',
              signedIn: get().cloudStatus.signedIn,
            },
          });
        })
        .finally(() => {
          flushing = null;
        });
    }
    return flushing;
  },
  completeCloudSignIn: async () => {
    const live = clearGuestPreview(liveSnapshot(get));
    if (live.accounts.length === 0 && live.transactions.length === 0) {
      // A new phone or a reinstall: bring the cloud copy down before uploading anything.
      await get().restoreFromCloud();
    }
    await get().flushCloud();
  },
  forgetCloudAccount: () => {
    const snapshot = liveSnapshot(get);
    persistSet(set, {
      ...snapshot,
      settings: withSettingsDefaults({
        ...snapshot.settings,
        cloudUserId: undefined,
        cloudSectionHashes: undefined,
        lastCloudFlushAt: undefined,
      }),
    });
    set({ cloudStatus: { lastError: null, signedIn: false } });
  },
  importBackupJson: (raw, password) => {
    if (flushing || isSmsBatching() || get().smsSync.status === 'scanning') {
      return { ok: false, error: 'busy' };
    }
    const validated = resolveBackupInput(raw, password);
    if (!validated.ok) {
      return { ok: false, error: validated.error };
    }
    return get().restorePreparedBackup(validated.data);
  },
  restorePreparedBackup: parsed => {
    if (flushing || isSmsBatching() || get().smsSync.status === 'scanning') {
      return { ok: false, error: 'busy' };
    }
    try {
      const validated = checkBackupPayload(parsed);
      if (!validated.ok) {
        return { ok: false, error: validated.error };
      }
      const current = liveSnapshot(get);
      const next: FinanceSnapshot = {
        ...emptySnapshot(current.profile.id),
        version: SCHEMA_VERSION,
        profile: {
          ...current.profile,
          ...(parsed.profile ?? {}),
          id: current.profile.id || parsed.profile?.id || 'local-user',
        },
        settings: withSettingsDefaults({
          ...current.settings,
          ...(parsed.settings ?? {}),
          userId: current.profile.id,
          pinHash: undefined,
          // Credentials are device-bound and are deliberately absent from backups.
          appLockEnabled: current.settings.appLockEnabled,
          biometricUnlock: current.settings.biometricUnlock,
          lastBackupFileAt: current.settings.lastBackupFileAt,
          lastCloudFlushAt: current.settings.lastCloudFlushAt,
          // Inbox cursors belong to this device's message provider.
          smsLastInboxAt: undefined,
          lastHistoricalImportAt: undefined,
          lastImportedSmsId: undefined,
          lastImportedTimestamp: undefined,
          lastSuccessfulSmsSyncAt: undefined,
          lastSuccessfulSmsSyncSmsDate: undefined,
          lastSuccessfulSmsSyncSmsId: undefined,
          lastSmsScanFailure: undefined,
        }),
        accounts: Array.isArray(parsed.accounts) ? parsed.accounts : current.accounts,
        transactions: Array.isArray(parsed.transactions)
          ? parsed.transactions
          : current.transactions,
        budgets: Array.isArray(parsed.budgets) ? parsed.budgets : current.budgets,
        budgetCategories: Array.isArray(parsed.budgetCategories)
          ? parsed.budgetCategories
          : current.budgetCategories,
        goals: Array.isArray(parsed.goals) ? parsed.goals : current.goals ?? [],
        recurring: Array.isArray(parsed.recurring) ? parsed.recurring : current.recurring ?? [],
        installmentPlans: Array.isArray(parsed.installmentPlans)
          ? parsed.installmentPlans
          : current.installmentPlans ?? [],
        cheques: Array.isArray(parsed.cheques) ? parsed.cheques : current.cheques ?? [],
        debts: Array.isArray(parsed.debts) ? parsed.debts : current.debts ?? [],
        challenges: Array.isArray(parsed.challenges) ? parsed.challenges : current.challenges ?? [],
        rules: Array.isArray(parsed.rules) ? parsed.rules : current.rules,
        transfers: Array.isArray(parsed.transfers) ? parsed.transfers : current.transfers,
        unknownSms: current.unknownSms,
        netWorthHistory: Array.isArray(parsed.netWorthHistory)
          ? parsed.netWorthHistory
          : current.netWorthHistory,
        syncQueue: [],
      };
      const cleaned = clearGuestPreview(next);
      const linked = relink(cleaned, cleaned.transactions);
      linked.syncQueue = [
        ...linked.accounts.map(account => createQueueItem('financial_accounts', account.id, 'upsert', account)),
        ...linked.transactions.map(tx => createQueueItem('transactions', tx.id, 'upsert', tx)),
      ];
      persistSet(set, linked, true);
    } catch {
      return { ok: false, error: 'storage' };
    }
    const { settings } = get().snapshot;
    set({ backupRestorePointAvailable: true });
    applyUserTheme({ theme: settings.theme, accentId: settings.accentId });
    pushVerifiedSendersToNative(settings);
    return { ok: true };
  },
  undoBackupRestore: () => {
    if (flushing || isSmsBatching() || get().smsSync.status === 'scanning') {
      return { ok: false, error: 'busy' };
    }
    try {
      const backup = requireDb().readRestorePoint();
      if (!backup) {
        return { ok: false, error: 'no-restore-point' };
      }
      const { settings } = get().snapshot;
      const restoredSettings = {
        ...backup.settings,
        appLockEnabled: settings.appLockEnabled,
        biometricUnlock: settings.biometricUnlock,
        lastBackupFileAt: settings.lastBackupFileAt,
      };
      persistSet(set, { ...backup, settings: restoredSettings });
      applyUserTheme({ theme: restoredSettings.theme, accentId: restoredSettings.accentId });
      pushVerifiedSendersToNative(restoredSettings);
    } catch {
      return { ok: false, error: 'storage' };
    }
    // Undo is already saved. Failing to remove its recovery copy must not report data loss.
    try {
      requireDb().clearRestorePoint();
      set({ backupRestorePointAvailable: false });
    } catch {
      // The same recovery point can still be used if needed.
    }
    return { ok: true };
  },
  enqueueFullUpload: () => {
    const snapshot = liveSnapshot(get);
    let queue = snapshot.syncQueue;
    for (const account of snapshot.accounts) {
      if (!account.id.startsWith('guest_')) {
        queue = enqueueSync(
          queue,
          createQueueItem('financial_accounts', account.id, 'upsert', account),
        );
      }
    }
    for (const tx of snapshot.transactions) {
      if (!isGuestFingerprint(tx.fingerprint, tx.id)) {
        queue = enqueueSync(queue, createQueueItem('transactions', tx.id, 'upsert', tx));
      }
    }
    persistSet(set, {
      ...snapshot,
      syncQueue: queue,
      // Section documents are compared by hash; forgetting the hashes resends all of them.
      settings: withSettingsDefaults({ ...snapshot.settings, cloudSectionHashes: undefined }),
    });
  },
  restoreFromCloud: async () => {
    const pulled = await pullCloudRecords();
    if (!pulled.ok) {
      return pulled;
    }
    // Merge onto the snapshot as it is after the network call.
    const current = clearGuestPreview(liveSnapshot(get));
    const sections = pulled.records.sections ?? {};
    const live = mergeCloudSections(current, sections, {
      freshDevice: current.accounts.length === 0 && current.transactions.length === 0,
    });
    const accountIds = new Set(live.accounts.map(a => a.id));
    const txIds = new Set(live.transactions.map(tx => tx.id));
    const smsIds = new Set(
      live.transactions.map(tx => tx.sourceSmsId).filter((id): id is string => Boolean(id)),
    );
    const newAccounts = pulled.records.accounts.filter(a => !accountIds.has(a.id));
    const newTxs = pulled.records.transactions.filter(
      tx => !txIds.has(tx.id) && !(tx.sourceSmsId && smsIds.has(tx.sourceSmsId)),
    );
    if (newAccounts.length === 0 && newTxs.length === 0) {
      if (Object.keys(sections).length > 0) {
        persistSet(set, live);
        applyUserTheme({ theme: live.settings.theme, accentId: live.settings.accentId });
      }
      return { ok: true, addedTransactions: 0, addedAccounts: 0, skipped: pulled.records.skipped };
    }
    const transactions = [...newTxs, ...live.transactions].sort(
      (a, b) => Date.parse(b.transactionDate) - Date.parse(a.transactionDate),
    );
    if (newTxs.some(tx => tx.manualTransferId)) {
      const manualGroups = groupManualTransfers(transactions);
      if (newTxs.some(tx => tx.manualTransferId &&
        !manualTransferPair(manualGroups.get(tx.manualTransferId) ?? []))) {
        return { ok: false, error: 'incomplete-transfer' };
      }
    }
    const linked = relink(live, transactions);
    const observations = latestSmsBalances(linked.transactions);
    const touched = [...new Set(newTxs.map(tx => tx.accountId))];
    // New accounts already carry their complete cloud balance. Only missing rows on
    // existing accounts need their incremental effect applied, once.
    let existingAccounts = live.accounts;
    for (const tx of [...newTxs].sort(
      (a, b) => Date.parse(a.transactionDate) - Date.parse(b.transactionDate),
    )) {
      if (accountIds.has(tx.accountId) && tx.source !== 'android_sms') {
        const affectsAmount = !tx.manualTransferId ||
          Date.parse(tx.transactionDate) > (observations.get(tx.accountId)?.dateMs ?? -Infinity);
        existingAccounts = applyBalance(existingAccounts, tx, affectsAmount);
      }
    }
    const smsTouched = touched.filter(id =>
      newTxs.some(tx => tx.accountId === id && hasSmsBalance(tx)),
    );
    const accounts = recomputeSmsBalancesFor(
      [...existingAccounts, ...newAccounts],
      linked.transactions,
      smsTouched,
    );
    persistSet(set, appendNetWorthPoint({ ...linked, accounts }));
    applyUserTheme({ theme: linked.settings.theme, accentId: linked.settings.accentId });
    return {
      ok: true,
      addedTransactions: newTxs.length,
      addedAccounts: newAccounts.length,
      skipped: pulled.records.skipped,
    };
  },
  refreshWealthPrices: async () => {
    const priced = liveSnapshot(get).accounts;
    const { accounts: nextAccounts, updated } = await refreshPricesFromHoldings(priced, {
      force: true,
    });
    if (updated === 0) {
      return 0;
    }
    // Apply only the repriced accounts, onto the snapshot as it is after the fetch.
    // An account edited or deleted meanwhile keeps the user's version.
    const repriced = new Map<string, { before: FinancialAccount; after: FinancialAccount }>();
    nextAccounts.forEach((after, index) => {
      if (after !== priced[index]) {
        repriced.set(after.id, { before: priced[index], after });
      }
    });
    const live = liveSnapshot(get);
    let applied = 0;
    const accounts = live.accounts.map(a => {
      const hit = repriced.get(a.id);
      if (hit && hit.before === a) {
        applied += 1;
        return hit.after;
      }
      return a;
    });
    if (applied > 0) {
      persistSet(set, appendNetWorthPoint({ ...live, accounts }));
    }
    return applied;
  },
}));

/**
 * The SMS transaction a manual entry would duplicate (same amount and direction within
 * 48 h, compatible merchant), if any. SMS-vs-SMS and transfers never count.
 */
export function findSmsDuplicateOf(
  transactions: Transaction[],
  tx: Transaction,
): Transaction | undefined {
  if (tx.source !== 'manual') {
    return undefined;
  }
  return findCrossSourceCandidates(transactions, tx)[0];
}

export function selectMonthStats(snapshot: MonthWindowInput, now = new Date()) {
  return monthlyTotals(financialMonthTransactions(snapshot, 0, now));
}

export function selectReviewItems(snapshot: Pick<FinanceSnapshot, 'transactions' | 'unknownSms'>): {
  transactions: Transaction[];
  unknown: UnknownSmsRecord[];
} {
  return {
    transactions: snapshot.transactions.filter(t => t.needsReview && !t.isConfirmed),
    unknown: snapshot.unknownSms,
  };
}
