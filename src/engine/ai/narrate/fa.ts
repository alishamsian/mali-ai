import { formatTomanLabel } from '../../../utils/currency/money';
import { toPersianDigits } from '../../../utils/numbers/digits';
import type { Fact, Period } from '../facts';

/** Formats a money figure; the screen swaps in a mask when balances are hidden. */
export type FormatMoney = (rial: number) => string;

const defaultMoney: FormatMoney = rial => formatTomanLabel(rial);
const count = (n: number) => toPersianDigits(n);
const periodName = (period: Period) => (period === 'current' ? 'این ماه' : 'ماه قبل');

const NO_DATA: Record<string, string> = {
  categories: 'هنوز هزینه‌ای در این بازه ثبت نشده که دسته‌ها را مقایسه کنم.',
  monthChange: 'برای مقایسه با ماه قبل هنوز هزینه‌ای ثبت نشده.',
  merchants: 'هنوز خریدی با نام فروشنده ثبت نشده.',
  transactions: 'هنوز تراکنشی ثبت نشده.',
};

type FactOf<K extends Fact['kind']> = Extract<Fact, { kind: K }>;

function monthSummary(fact: FactOf<'monthSummary'>, money: FormatMoney): string {
  const period = periodName(fact.period);
  switch (fact.focus) {
    case 'expense':
      return `${period} ${money(fact.expenseRial)} هزینه ثبت شده است.`;
    case 'income':
      return `${period} ${money(fact.incomeRial)} درآمد ثبت شده است.`;
    case 'savings':
      return fact.savingsRial >= 0
        ? `پس‌انداز ${period} ${money(fact.savingsRial)} است.`
        : `${period} ${money(fact.savingsRial)} بیشتر از درآمد خرج شده است.`;
    case 'overview':
      return `${period}: درآمد ${money(fact.incomeRial)}، هزینه ${money(fact.expenseRial)}، ${
        fact.savingsRial >= 0 ? 'پس‌انداز' : 'کسری'
      } ${money(fact.savingsRial)}.`;
  }
}

function topCategories(fact: FactOf<'topCategories'>, money: FormatMoney): string {
  const [first, ...rest] = fact.rows;
  const lead = `بیشترین هزینهٔ ${periodName(fact.period)} در «${first.label}» بوده: ${money(first.amountRial)}.`;
  if (rest.length === 0) {
    return lead;
  }
  return `${lead} بعد از آن ${rest.map(row => `«${row.label}» (${money(row.amountRial)})`).join(' و ')}.`;
}

function forecast(fact: FactOf<'forecast'>, money: FormatMoney): string {
  const lead =
    `تا امروز ${money(fact.spentRial)} خرج شده و با همین روند، آخر ماه به حدود ${money(fact.projectedRial)} می‌رسد ` +
    `(بین ${money(fact.lowRial)} تا ${money(fact.highRial)}).`;
  return fact.lastMonthRial > 0 ? `${lead} ماه قبل ${money(fact.lastMonthRial)} بود.` : lead;
}

function safeToSpend(fact: FactOf<'safeToSpend'>, money: FormatMoney): string {
  if (fact.basis === 'none') {
    return 'برای حساب سقف خرج روزانه، بودجهٔ ماهانه یا درآمد این ماه لازم است.';
  }
  const basis = fact.basis === 'budget' ? 'بودجهٔ ماهانه' : 'درآمد این ماه';
  return fact.leftRial >= 0
    ? `امروز تا ${money(fact.leftRial)} دیگر می‌توانی خرج کنی؛ سقف امروز بر پایهٔ ${basis} ${money(fact.capRial)} است.`
    : `امروز ${money(fact.leftRial)} از سقف روزانه (${money(fact.capRial)}) جلوتر رفته‌ای.`;
}

function monthChange(fact: FactOf<'monthChange'>, money: FormatMoney): string {
  const lead =
    fact.deltaRial === 0
      ? 'خرج این ماه تا امروز با همین بازهٔ ماه قبل برابر است.'
      : `این ماه تا امروز ${money(fact.deltaRial)} ${fact.deltaRial > 0 ? 'بیشتر' : 'کمتر'} از همین بازهٔ ماه قبل خرج شده.`;
  const mover = fact.movers.find(row => row.deltaRial !== 0);
  return mover
    ? `${lead} بیشترین تغییر در «${mover.label}» بوده (${money(mover.deltaRial)} ${mover.deltaRial > 0 ? 'بیشتر' : 'کمتر'}).`
    : lead;
}

function topMerchants(fact: FactOf<'topMerchants'>, money: FormatMoney): string {
  const [first, ...rest] = fact.rows;
  const lead =
    `در ${count(fact.days)} روز گذشته بیشترین خرج در «${first.name}» بوده: ` +
    `${money(first.totalRial)} در ${count(first.count)} خرید.`;
  return rest.length > 0 ? `${lead} بعد از آن ${rest.map(row => `«${row.name}»`).join(' و ')}.` : lead;
}

/** Fact → one Persian answer. Templates only: no number is ever invented here. */
export function narrate(fact: Fact, format: FormatMoney = defaultMoney): string {
  const money: FormatMoney = rial => format(Math.abs(rial));
  switch (fact.kind) {
    case 'monthSummary':
      return monthSummary(fact, money);
    case 'categorySpend':
      return fact.amountRial > 0
        ? `هزینهٔ «${fact.label}» ${periodName(fact.period)} ${money(fact.amountRial)} است.`
        : `${periodName(fact.period)} هزینه‌ای در «${fact.label}» ثبت نشده.`;
    case 'topCategories':
      return topCategories(fact, money);
    case 'forecast':
      return forecast(fact, money);
    case 'safeToSpend':
      return safeToSpend(fact, money);
    case 'monthChange':
      return monthChange(fact, money);
    case 'topMerchants':
      return topMerchants(fact, money);
    case 'balance':
      return fact.accountCount === 0
        ? 'هنوز حسابی ثبت نشده.'
        : `موجودی مجموع ${count(fact.accountCount)} حساب ${fact.totalRial < 0 ? 'منفی ' : ''}${money(fact.totalRial)} است.`;
    case 'reviewQueue':
      return fact.reviewCount === 0 && fact.unknownSmsCount === 0
        ? 'صف بررسی خالی است.'
        : `${count(fact.reviewCount)} تراکنش در صف بررسی و ${count(fact.unknownSmsCount)} پیامک ناشناخته مانده است.`;
    case 'transfers':
      return fact.count === 0
        ? `${periodName(fact.period)} انتقالی بین حساب‌های خودت ثبت نشده.`
        : `${periodName(fact.period)} ${count(fact.count)} انتقال بین حساب‌های خودت، جمعاً ${money(fact.totalRial)}.`;
    case 'lastTransaction':
      return `آخرین تراکنش: ${fact.merchant ?? (fact.isIncome ? 'واریز' : 'برداشت')}، ${money(fact.amountRial)}.`;
    case 'noData':
      return NO_DATA[fact.topic] ?? 'هنوز دادهٔ کافی برای جواب این سؤال نیست.';
  }
}
