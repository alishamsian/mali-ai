import { dayPattern } from './dayPattern';
import type { Transaction } from '../../types/finance';

jest.mock('jalaliday', () =>
  jest.requireActual('../../../node_modules/jalaliday/src/dayjs/plugin.ts'),
);
const tx = (id: string, date: string, amountRial: number, over: Partial<Transaction> = {}): Transaction => ({
  id,
  userId: 'u',
  accountId: 'a',
  type: 'purchase',
  direction: 'out',
  amountRial,
  currency: 'IRR',
  categoryId: 'food',
  source: 'manual',
  transactionDate: date,
  createdAt: date,
  updatedAt: date,
  ...over,
} as Transaction);

test('compares this day by hour and category with the same weekday of past weeks', () => {
  const p = dayPattern(
    [
      tx('t1', '2026-10-31T10:00:00+03:30', 100_000),
      tx('t2', '2026-10-31T18:00:00+03:30', 50_000, { categoryId: 'transport' }),
      tx('w1', '2026-10-24T09:00:00+03:30', 200_000),
      tx('w2', '2026-10-17T20:00:00+03:30', 100_000),
      tx('in', '2026-10-31T11:00:00+03:30', 900_000, { direction: 'in', type: 'deposit', categoryId: 'income' }),
    ],
    '1405-08-09',
  );
  expect(p.sampleDays).toBe(2);
  expect(p.hours[9]).toBe(0);
  expect(p.hours[10]).toBe(100_000);
  expect(p.hours[23]).toBe(150_000);
  expect(p.typicalHours[9]).toBe(100_000);
  expect(p.typicalHours[23]).toBe(150_000);
  expect(p.categories[0]).toEqual({ categoryId: 'food', rial: 100_000, typicalRial: 150_000 });
  expect(p.categories.find(c => c.categoryId === 'income')).toBeUndefined();
});
