import { toEnglishDigits } from '../../utils/numbers/digits';
import { normalizePersianArabicLetters } from '../../utils/strings/text';
import { jalaliMonthStartMs, namedJalaliMonth } from './jalaliMonths';

export type ParsedQuery = {
  /** What is left to match against merchant, notes and category. */
  text: string;
  minRial?: number;
  maxRial?: number;
  fromMs?: number;
  toMs?: number;
  /** Short labels for what was understood, shown as chips. */
  chips: string[];
};

const UNIT: Record<string, number> = { هزار: 1_000, میلیون: 1_000_000, ملیون: 1_000_000 };
const DAY = 86_400_000;
const MONTHS = /(فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|آذر|دی|بهمن|اسفند)/;

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * Reads plain Persian like «کافه ماه قبل بیشتر از ۲۰۰ هزار»: amount bounds in toman
 * (هزار/میلیون), today, yesterday, this week, this or last month and Jalali month names.
 * Whatever is not understood stays as search text.
 */
export function parseSearchQuery(raw: string, now = new Date()): ParsedQuery {
  let text = normalizePersianArabicLetters(toEnglishDigits(raw)).replace(/[,٬]/g, '');
  const out: ParsedQuery = { text: '', chips: [] };
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const m = text.match(re);
    if (m) {
      fn(m);
      text = text.replace(m[0], ' ');
    }
  };
  const rial = (n: string, unit?: string) => Math.round(Number(n) * (unit ? UNIT[unit] : 1)) * 10;
  const label = (word: string, n: string, unit?: string) =>
    `${word} از ${n}${unit ? ` ${unit}` : ''}`;
  take(/(?:بیشتر|بالای|بالاتر) از\s*([\d.]+)\s*(هزار|میلیون|ملیون)?/, m => {
    out.minRial = rial(m[1], m[2]);
    out.chips.push(label('بیشتر', m[1], m[2]));
  });
  take(/(?:کمتر|زیر) از\s*([\d.]+)\s*(هزار|میلیون|ملیون)?/, m => {
    out.maxRial = rial(m[1], m[2]);
    out.chips.push(label('کمتر', m[1], m[2]));
  });
  const today = startOfDay(now);
  take(/دیروز/, () => {
    out.fromMs = today - DAY;
    out.toMs = today;
    out.chips.push('دیروز');
  });
  take(/امروز/, () => {
    out.fromMs = today;
    out.chips.push('امروز');
  });
  take(/این هفته/, () => {
    out.fromMs = today - ((now.getDay() + 1) % 7) * DAY;
    out.chips.push('این هفته');
  });
  take(/ماه (?:قبل|پیش)/, () => {
    out.fromMs = jalaliMonthStartMs(now, -1);
    out.toMs = jalaliMonthStartMs(now, 0);
    out.chips.push('ماه قبل');
  });
  take(/این ماه/, () => {
    out.fromMs = jalaliMonthStartMs(now, 0);
    out.chips.push('این ماه');
  });
  take(MONTHS, m => {
    Object.assign(out, namedJalaliMonth(m[1], now));
    out.chips.push(m[1]);
  });
  out.text = text.replace(/\s+/g, ' ').trim();
  return out;
}
