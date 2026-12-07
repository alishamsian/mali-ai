import type { FinancialAccount, Transaction } from '../../types/finance';

const COLUMNS = 'date,type,direction,amount_rial,merchant,category,source,confidence,id,account_id,account_name';
const FORMULA_START = /^[\s\u200b-\u200f\u202a-\u202e\u2060-\u206f]*[=+\-@＝＋－＠]/u;

function csvText(value: string): string {
  // Spreadsheet programs can evaluate a formula even in a quoted CSV cell.
  const literal = FORMULA_START.test(value) ? `'${value}` : value;
  return `"${literal.replace(/"/g, '""')}"`;
}

export function transactionsToCsv(
  transactions: Transaction[],
  accounts: Pick<FinancialAccount, 'id' | 'name'>[] = [],
  options: { notes?: boolean } = {},
): string {
  const names = new Map(accounts.map(account => [account.id, account.name]));
  const rows = [...transactions]
    .sort((a, b) => Date.parse(b.transactionDate) - Date.parse(a.transactionDate))
    .map(tx => [
      csvText(tx.transactionDate),
      csvText(tx.type),
      csvText(tx.direction),
      tx.amountRial,
      csvText(tx.merchant ?? ''),
      csvText(tx.categoryId),
      csvText(tx.source),
      tx.confidence,
      csvText(tx.id),
      csvText(tx.accountId),
      csvText(names.get(tx.accountId) ?? ''),
      ...(options.notes ? [csvText(tx.notes ?? '')] : []),
    ].join(','));
  const header = options.notes ? `${COLUMNS},notes` : COLUMNS;
  return `\uFEFF${[header, ...rows].join('\r\n')}\r\n`;
}
