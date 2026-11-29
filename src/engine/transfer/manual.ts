import type { FinancialAccount, Transaction } from '../../types/finance';

export type ManualTransferInput = {
  sourceAccountId: string;
  destinationAccountId: string;
  amountRial: number;
  transactionDate: string;
  notes?: string;
  merchant?: string;
};

export const isTransferAccount = (account: FinancialAccount): boolean =>
  !account.id.startsWith('guest_') && account.kind !== 'asset';

/** Only warn for a matching bank movement on one of the selected accounts. */
export function findTransferSmsMatch(transactions: Transaction[], draft: ManualTransferInput) {
  const at = Date.parse(draft.transactionDate);
  const windowMs = 48 * 60 * 60 * 1000;
  return transactions.find(
    tx =>
      tx.source === 'android_sms' &&
      tx.amountRial === draft.amountRial &&
      Math.abs(Date.parse(tx.transactionDate) - at) <= windowMs &&
      ((tx.direction === 'out' && tx.accountId === draft.sourceAccountId) ||
        (tx.direction === 'in' && tx.accountId === draft.destinationAccountId)),
  );
}

/** Outbound first. The marker survives persistence, ordering and changes to amounts or dates. */
export function manualTransferPair(rows: Transaction[]): [Transaction, Transaction] | undefined {
  const outbound = rows.find(row => row.direction === 'out');
  const inbound = rows.find(row => row.direction === 'in');
  if (
    rows.length !== 2 ||
    !outbound ||
    !inbound ||
    outbound.id === inbound.id ||
    outbound.source !== 'manual' ||
    inbound.source !== 'manual' ||
    outbound.accountId === inbound.accountId ||
    outbound.amountRial !== inbound.amountRial ||
    !Number.isSafeInteger(outbound.amountRial) ||
    outbound.amountRial <= 0 ||
    outbound.transactionDate !== inbound.transactionDate ||
    !Number.isFinite(Date.parse(outbound.transactionDate)) ||
    rows.some(row => row.balanceAfterRial != null || row.balanceReconciliation || row.debtId)
  ) {
    return undefined;
  }
  return [outbound, inbound];
}

export function groupManualTransfers(transactions: Transaction[]): Map<string, Transaction[]> {
  const groups = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    if (tx.manualTransferId) {
      const group = groups.get(tx.manualTransferId);
      if (group) group.push(tx);
      else groups.set(tx.manualTransferId, [tx]);
    }
  }
  return groups;
}

/** The old manual form gave both legs the same timestamp-based id stem. */
export function migrateManualTransfers(transactions: Transaction[]): Transaction[] {
  const byId = new Map(
    transactions
      .filter(
        tx => tx.source === 'manual' && !tx.manualTransferId && /^tx_\d+_(out|in)$/.test(tx.id),
      )
      .map(tx => [tx.id, tx]),
  );
  const migrated = new Map<string, string>();
  for (const out of byId.values()) {
    const match = /^(tx_\d+)_out$/.exec(out.id);
    if (!match || out.manualTransferId || out.direction !== 'out') {
      continue;
    }
    const incoming = byId.get(`${match[1]}_in`);
    if (
      !incoming ||
      incoming.manualTransferId ||
      (!(out.transferId && out.transferId === incoming.transferId) &&
        (out.categoryId !== 'transfer' || incoming.categoryId !== 'transfer')) ||
      !manualTransferPair([out, incoming])
    ) {
      continue;
    }
    const pairId = `mt_legacy_${match[1]}`;
    migrated.set(out.id, pairId);
    migrated.set(incoming.id, pairId);
  }
  return migrated.size
    ? transactions.map(tx => {
        const id = migrated.get(tx.id);
        return id ? { ...tx, manualTransferId: id } : tx;
      })
    : transactions;
}
