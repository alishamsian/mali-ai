import type { CategoryId, Transaction } from '../../types/finance';
import { expenseDeltaRial } from './analytics';
import { shiftDayKey, transactionsForDay } from './dailyLedger';

export type DayPattern = {
  /** Running spend at the end of each hour (0–23) on this day. */
  hours: number[];
  /** The same for a typical same weekday (average over past weeks that had activity). */
  typicalHours: number[];
  /** How many past same weekdays the typical line is built from (0 = no history yet). */
  sampleDays: number;
  /** Spend by category on this day next to its typical same-weekday value, largest first. */
  categories: { categoryId: CategoryId; rial: number; typicalRial: number }[];
};

function cumulativeByHour(transactions: Transaction[]): number[] {
  const hours = new Array<number>(24).fill(0);
  for (const tx of transactions) {
    hours[new Date(tx.transactionDate).getHours()] += expenseDeltaRial(tx);
  }
  let run = 0;
  return hours.map(rial => {
    run += rial;
    return Math.max(0, run);
  });
}

/** This day's spending by hour and category against the same weekday over the past weeks. */
export function dayPattern(transactions: Transaction[], dayKey: string, weeks = 8): DayPattern {
  const today = transactionsForDay(transactions, dayKey);
  const past = Array.from({ length: weeks }, (_, i) =>
    transactionsForDay(transactions, shiftDayKey(dayKey, -7 * (i + 1))),
  ).filter(day => day.length > 0);
  const typicalHours = new Array<number>(24).fill(0);
  const typicalCats = new Map<CategoryId, number>();
  for (const day of past) {
    cumulativeByHour(day).forEach((rial, h) => {
      typicalHours[h] += rial / past.length;
    });
    for (const tx of day) {
      const rial = expenseDeltaRial(tx);
      if (rial) {
        typicalCats.set(tx.categoryId, (typicalCats.get(tx.categoryId) ?? 0) + rial / past.length);
      }
    }
  }
  const todayCats = new Map<CategoryId, number>();
  for (const tx of today) {
    const rial = expenseDeltaRial(tx);
    if (rial) {
      todayCats.set(tx.categoryId, (todayCats.get(tx.categoryId) ?? 0) + rial);
    }
  }
  const ids = new Set<CategoryId>([...todayCats.keys(), ...typicalCats.keys()]);
  const categories = [...ids]
    .map(categoryId => ({
      categoryId,
      rial: Math.max(0, todayCats.get(categoryId) ?? 0),
      typicalRial: Math.max(0, typicalCats.get(categoryId) ?? 0),
    }))
    .filter(c => c.rial > 0 || c.typicalRial > 0)
    .sort((a, b) => Math.max(b.rial, b.typicalRial) - Math.max(a.rial, a.typicalRial))
    .slice(0, 5);
  return { hours: cumulativeByHour(today), typicalHours, sampleDays: past.length, categories };
}
