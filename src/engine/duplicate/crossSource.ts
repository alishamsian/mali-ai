import type { Transaction } from '../../types/finance';

type DuplicateCandidate = Pick<Transaction,
  'amountRial' | 'direction' | 'transactionDate' | 'merchant' | 'id' | 'type' | 'accountId' | 'source'
>;

export function findCrossSourceCandidates(
  existing: Transaction[],
  candidate: DuplicateCandidate,
  windowHours = 48,
): Transaction[] {
  const opposite = candidate.source === 'manual' ? 'android_sms' : candidate.source === 'android_sms' ? 'manual' : null;
  if (!opposite || candidate.type === 'transfer') {
    return [];
  }
  const t = Date.parse(candidate.transactionDate);
  if (!Number.isFinite(t)) {
    return [];
  }
  return existing.filter(tx => {
    if (tx.source !== opposite || tx.accountId !== candidate.accountId ||
        tx.id === candidate.id || tx.balanceReconciliation || tx.manualTransferId) {
      return false;
    }
    if (tx.type === 'transfer' || tx.transferId) {
      return false;
    }
    if (tx.amountRial !== candidate.amountRial || tx.direction !== candidate.direction) {
      return false;
    }
    const hours = Math.abs(Date.parse(tx.transactionDate) - t) / 36e5;
    if (!Number.isFinite(hours) || hours > windowHours) {
      return false;
    }
    const a = (tx.merchant ?? '').trim();
    const b = (candidate.merchant ?? '').trim();
    if (a && b && a !== b && !a.includes(b) && !b.includes(a)) {
      return false;
    }
    return true;
  });
}

export function findCrossSourceDuplicate(
  existing: Transaction[],
  candidate: DuplicateCandidate,
  windowHours = 48,
): Transaction | undefined {
  const [match, another] = findCrossSourceCandidates(existing, candidate, windowHours);
  return another ? undefined : match;
}
