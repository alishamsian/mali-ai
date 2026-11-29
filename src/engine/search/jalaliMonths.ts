import {
  isoForJalaliDayKey,
  jalaliKey,
  shiftJalaliMonth,
  toJalaliYmd,
} from '../../utils/dates/jalali';

const NAMES = [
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
];

function startMs(year: number, month: number): number {
  const d = new Date(isoForJalaliDayKey(jalaliKey(year, month, 1)));
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Local midnight on day 1 of the Jalali month `offset` months from `now`. */
export function jalaliMonthStartMs(now: Date, offset: number): number {
  const { year, month } = toJalaliYmd(now.toISOString());
  const target = shiftJalaliMonth(year, month, offset);
  return startMs(target.year, target.month);
}

/** A named Jalali month: this year's, or last year's when it has not come yet. */
export function namedJalaliMonth(name: string, now: Date): { fromMs: number; toMs: number } {
  const month = NAMES.indexOf(name) + 1;
  const today = toJalaliYmd(now.toISOString());
  const year = month > today.month ? today.year - 1 : today.year;
  const next = shiftJalaliMonth(year, month, 1);
  return { fromMs: startMs(year, month), toMs: startMs(next.year, next.month) };
}
