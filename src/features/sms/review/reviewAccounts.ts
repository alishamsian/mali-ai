import type { FinancialAccount, Transaction } from '../../../types/finance';

export function smsAccountIsAmbiguous(
  accounts: FinancialAccount[],
  bankId: string,
  cardLast4?: string,
): boolean {
  const bankAccounts = accounts.filter(account => account.kind === 'bank' && account.bankId === bankId);
  if (cardLast4) {
    return bankAccounts.filter(account => account.cardLast4 === cardLast4 && !account.id.startsWith('acc_sms_')).length > 1;
  }
  return bankAccounts.filter(account => account.cardLast4 || !account.id.startsWith('acc_sms_')).length > 1;
}

export function eligibleReviewAccounts(accounts: FinancialAccount[], tx: Transaction): FinancialAccount[] {
  const current = accounts.find(account => account.id === tx.accountId);
  if (tx.source !== 'android_sms' || !tx.needsReview || tx.isConfirmed || !current?.bankId ||
      tx.manualTransferId || tx.balanceReconciliation || tx.debtId) {
    return [];
  }
  return accounts.filter(account =>
    account.id !== tx.accountId &&
    account.kind === 'bank' &&
    account.bankId === current.bankId &&
    (!tx.cardLast4 || tx.cardLast4 === account.cardLast4),
  );
}

export function reviewNeedsAccountCheck(accounts: FinancialAccount[], tx: Transaction): boolean {
  const current = accounts.find(account => account.id === tx.accountId);
  return !current || Boolean(
    tx.source === 'android_sms' && !tx.smsAccountReviewed && current.bankId &&
    (tx.cardLast4 || !current.cardLast4) &&
    smsAccountIsAmbiguous(accounts, current.bankId, tx.cardLast4),
  );
}

export function canConfirmReviewInBatch(accounts: FinancialAccount[], tx: Transaction): boolean {
  return tx.needsReview && !tx.isConfirmed && !tx.manualTransferId &&
    tx.confidence >= 0.6 && tx.type !== 'unknown' &&
    !reviewNeedsAccountCheck(accounts, tx);
}
