import type { FinanceSnapshot } from '../../database/schema/snapshot';
import { reconcileBankBalances } from './balanceGaps';

const DAY_MS = 86_400_000;
export const BALANCE_FRESHNESS_DAYS = 14;

export type AccountHealthStatus = 'insufficient' | 'stale' | 'gap' | 'review' | 'matched';

export function dataHealth(
  snapshot: Pick<FinanceSnapshot, 'accounts' | 'transactions' | 'settings' | 'unknownSms'>,
  now = new Date(),
) {
  const { accounts, transactions, settings, unknownSms } = snapshot;
  const balance = reconcileBankBalances(transactions, now);
  const nowMs = now.getTime();
  const freshSince = nowMs - BALANCE_FRESHNESS_DAYS * DAY_MS;
  const messages = new Map<
    string,
    { lastSmsAt?: string; latestBalanceAt: number; reviewCount: number }
  >();
  let lastSmsAt: string | undefined;

  for (const tx of transactions) {
    const time = Date.parse(tx.transactionDate);
    if (tx.source !== 'android_sms' || !Number.isFinite(time) || time > nowMs) {
      continue;
    }
    const account = messages.get(tx.accountId) ?? { latestBalanceAt: 0, reviewCount: 0 };
    if (!account.lastSmsAt || time > Date.parse(account.lastSmsAt)) {
      account.lastSmsAt = tx.transactionDate;
    }
    if (!lastSmsAt || time > Date.parse(lastSmsAt)) {
      lastSmsAt = tx.transactionDate;
    }
    if (tx.needsReview || tx.isConfirmed === false) {
      account.reviewCount += 1;
    } else if (tx.balanceAfterRial != null && tx.direction !== 'internal') {
      account.latestBalanceAt = Math.max(account.latestBalanceAt, time);
    }
    messages.set(tx.accountId, account);
  }

  const gapsByAccount = new Map<string, number>();
  for (const gap of balance.gaps) {
    gapsByAccount.set(gap.accountId, (gapsByAccount.get(gap.accountId) ?? 0) + 1);
  }

  const accountHealth = accounts
    .filter(
      account =>
        !account.id.startsWith('guest_') &&
        (account.kind === 'bank' || account.kind === 'card' || messages.has(account.id)),
    )
    .map(account => {
      const observations = messages.get(account.id);
      const totals = balance.accounts.get(account.id) ?? { checked: 0, matched: 0, reconciled: 0 };
      const gapCount = gapsByAccount.get(account.id) ?? 0;
      const reviewCount = observations?.reviewCount ?? 0;
      const latestBalanceAt = observations?.latestBalanceAt ?? 0;
      let status: AccountHealthStatus = 'insufficient';
      if (gapCount) status = 'gap';
      else if (reviewCount) status = 'review';
      else if (latestBalanceAt && latestBalanceAt < freshSince) status = 'stale';
      else if (totals.checked) status = 'matched';
      return {
        account,
        status,
        lastSmsAt: observations?.lastSmsAt,
        gapCount,
        reviewCount,
        ...totals,
      };
    });

  const lastScanAt = [settings.lastSuccessfulSmsSyncAt, settings.lastHistoricalImportAt]
    .filter((at): at is string => Boolean(at && Date.parse(at) <= nowMs))
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  const accountIds = new Set(accountHealth.map(item => item.account.id));
  return {
    accountHealth,
    lastSmsAt,
    lastScanAt,
    scanFailure: settings.smsProcessingEnabled ? settings.lastSmsScanFailure : undefined,
    lastBackupAt: settings.lastBackupFileAt,
    reviewCount: unknownSms.length + accountHealth.reduce((sum, item) => sum + item.reviewCount, 0),
    gaps: balance.gaps.filter(gap => accountIds.has(gap.accountId)),
  };
}
