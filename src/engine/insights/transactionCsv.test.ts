import type { Transaction } from '../../types/finance';
import { transactionsToCsv } from './transactionCsv';

test('exports a UTF-8 spreadsheet with escaped Persian text and formula-like cells as text', () => {
  const tx = {
    id: 't1',
    accountId: 'a',
    transactionDate: '2026-11-30T08:00:00Z',
    type: 'purchase',
    direction: 'out',
    amountRial: 150_000,
    merchant: 'فروشگاه، "تهران", مرکز\nطبقهٔ دوم',
    categoryId: 'shopping',
    source: 'manual',
    confidence: 1,
  } as Transaction;
  const text = transactionsToCsv([
    tx,
    { ...tx, id: 't2', merchant: '\t=1+1', transactionDate: '2026-11-30T09:00:00Z' },
  ], [{ id: 'a', name: 'حساب "ملت", تهران' }]);

  expect(text).toBe(
    '\uFEFFdate,type,direction,amount_rial,merchant,category,source,confidence,id,account_id,account_name\r\n' +
    `"2026-11-30T09:00:00Z","purchase","out",150000,"'\t=1+1","shopping","manual",1,"t2","a","حساب ""ملت"", تهران"\r\n` +
    `"2026-11-30T08:00:00Z","purchase","out",150000,"فروشگاه، ""تهران"", مرکز\nطبقهٔ دوم","shopping","manual",1,"t1","a","حساب ""ملت"", تهران"\r\n`,
  );
});
