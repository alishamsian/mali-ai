import type { Transaction } from '../../types/finance';
import { expenseDeltaRial, netExpenseRial } from './analytics';
import { jalaliDayKey, shiftJalaliDayKey, toJalaliYmd } from '../../utils/dates/jalali';
import { financialMonthStart, localDaysBetween, sameTimeInMonth, transactionsInPeriod, type FinancialMonthSettings } from './monthPeriod';

export const JALALI_MONTHS = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
] as const;

const GREGORIAN_MONTHS = [
  'ژانویه', 'فوریه', 'مارس', 'آوریل', 'مه', 'ژوئن',
  'ژوئیه', 'اوت', 'سپتامبر', 'اکتبر', 'نوامبر', 'دسامبر',
] as const;

const WEEKDAYS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'] as const;
const WEEKDAY_NAMES = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'] as const;

export interface SpendPoint {
  /** Short label under the chart (weekday letter or month name). */
  label: string;
  /** Second label line (day of month); empty for months. */
  sub: string;
  /** Full name for screen readers. */
  name: string;
  /** Expense in rial; null for days/months that have not happened yet. */
  current: number | null;
  /** Same slot one period earlier (last week / same month last year). */
  previous: number;
}

export interface SpendSeries {
  points: SpendPoint[];
  /** Index of today / this month — the default selection. */
  todayIndex: number;
  currentTotal: number;
  /** Previous period up to the same point, so a half-finished week compares fairly. */
  previousToDate: number;
}

function expenseByDay(transactions: Transaction[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const tx of transactions) {
    const delta = expenseDeltaRial(tx);
    if (delta === 0) {
      continue;
    }
    const key = jalaliDayKey(tx.transactionDate);
    map.set(key, (map.get(key) ?? 0) + delta);
  }
  return map;
}

/** Saturday-first week compared with the week before, at the same local time. */
export function weekSpendSeries(
  transactions: Transaction[],
  now: Date,
): SpendSeries & { currentTransactions: Transaction[]; previousTransactions: Transaction[] } {
  const todayKey = jalaliDayKey(now);
  // JS getDay: Sun=0 … Sat=6 → Sat=0 … Fri=6
  const todayIndex = (now.getDay() + 1) % 7;
  const midnightWithOffset = (offset: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  const start = midnightWithOffset(-todayIndex);
  const end = midnightWithOffset(7 - todayIndex);
  const previousStart = midnightWithOffset(-todayIndex - 7);
  const previousAsOf = new Date(now);
  previousAsOf.setDate(now.getDate() - 7);
  const currentTransactions = transactionsInPeriod(transactions, start, end, now);
  const previousWeek = transactionsInPeriod(transactions, previousStart, start);
  const previousTransactions = transactionsInPeriod(previousWeek, previousStart, start, previousAsOf);
  const currentByDay = expenseByDay(currentTransactions);
  const previousByDay = expenseByDay(previousWeek);
  const previousDayStart = midnightWithOffset(-7);
  const previousDayEnd = midnightWithOffset(-6);
  const comparableDay = netExpenseRial(transactionsInPeriod(previousTransactions, previousDayStart, previousDayEnd));
  const points: SpendPoint[] = WEEKDAYS.map((label, i) => {
    const key = shiftJalaliDayKey(todayKey, i - todayIndex);
    const day = Number(key.split('-')[2]);
    return {
      label,
      sub: String(day),
      name: WEEKDAY_NAMES[i],
      current: i <= todayIndex ? Math.max(0, currentByDay.get(key) ?? 0) : null,
      previous: i === todayIndex
        ? comparableDay
        : Math.max(0, previousByDay.get(shiftJalaliDayKey(key, -7)) ?? 0),
    };
  });
  return {
    points, todayIndex, currentTransactions, previousTransactions,
    currentTotal: netExpenseRial(currentTransactions),
    previousToDate: netExpenseRial(previousTransactions),
  };
}

export function financialMonthLabel(start: Date, settings: FinancialMonthSettings) {
  if (settings.calendar === 'gregorian') {
    return { month: GREGORIAN_MONTHS[start.getMonth()], year: start.getFullYear(), day: start.getDate() };
  }
  const { year, month, day } = toJalaliYmd(start.toISOString());
  return { month: JALALI_MONTHS[month - 1], year, day };
}

/** Last `count` financial months, each against the same month a year earlier. */
export function monthsSpendSeries(
  transactions: Transaction[],
  now: Date,
  settings: FinancialMonthSettings = {},
  count = 6,
): SpendSeries {
  const periodStart = (offset: number) => financialMonthStart({ settings }, now, offset);
  let end = periodStart(1 - count);
  let previousEnd = periodStart(1 - count - 12);
  const points: SpendPoint[] = [];
  for (let offset = 1 - count; offset <= 0; offset += 1) {
    const start = end;
    const previousStart = previousEnd;
    end = periodStart(offset + 1);
    previousEnd = periodStart(offset - 11);
    const { month, year } = financialMonthLabel(start, settings);
    const previousAsOf = offset === 0
      ? sameTimeInMonth(now, localDaysBetween(start, now) + 1, previousStart)
      : undefined;
    points.push({
      label: month,
      sub: '',
      name: `${month} ${year}`,
      current: netExpenseRial(transactionsInPeriod(transactions, start, end, now)),
      previous: netExpenseRial(transactionsInPeriod(transactions, previousStart, previousEnd, previousAsOf)),
    });
  }
  return {
    points, todayIndex: count - 1,
    currentTotal: points.reduce((sum, point) => sum + (point.current ?? 0), 0),
    previousToDate: points.reduce((sum, point) => sum + point.previous, 0),
  };
}
