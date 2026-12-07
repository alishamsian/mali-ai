import type { CategoryId } from '../../../types/finance';
import { toEnglishDigits } from '../../../utils/numbers/digits';
import { normalizePersianArabicLetters } from '../../../utils/strings/text';
import type { Period } from '../facts';
import type { ToolCall } from '../tools/registry';

/** One spelling for the same words: Arabic letters, digits, half-spaces and spacing. */
export function normalizeQuestion(question: string): string {
  return toEnglishDigits(normalizePersianArabicLetters(question))
    .replace(/[‌‎‏]/g, ' ')
    .replace(/[؟?!.،,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const PREVIOUS_MONTH = /ماه (قبل|پیش|گذشته|پیشین)/;

function periodOf(q: string): Period {
  return PREVIOUS_MONTH.test(q) ? 'previous' : 'current';
}

/** Everyday words per category. «خرید» is left out: «آخرین خرید» is not about shopping. */
const CATEGORY_WORDS: [CategoryId, RegExp][] = [
  ['food', /غذا|خوراک|رستوران|کافه|فست ?فود|سوپر ?مارکت|(^| )(نون|نان)/],
  ['housing', /اجاره|مسکن|رهن/],
  ['transport', /حمل و نقل|تاکسی|اسنپ|تپسی|بنزین|مترو|رفت و آمد/],
  ['bills', /قبض|قبوض|برق|گاز|اینترنت/],
  ['health', /دارو|دکتر|درمان|پزشک|بیمارستان/],
  ['entertainment', /تفریح|سینما/],
  ['education', /آموزش|کلاس|کتاب|شهریه/],
  ['travel', /سفر|هتل|بلیط|بلیت/],
  ['clothing', /لباس|پوشاک|کفش/],
  ['subscriptions', /اشتراک/],
  ['fee', /کارمزد/],
];

function categoryOf(q: string): CategoryId | null {
  return CATEGORY_WORDS.find(([, words]) => words.test(q))?.[0] ?? null;
}

/** A rule turns a normalized question into a call, or passes with null. */
type Rule = (q: string) => ToolCall | null;

const when = (pattern: RegExp, call: (q: string) => ToolCall): Rule => q => (pattern.test(q) ? call(q) : null);

const categoryRule: Rule = q => {
  const category = categoryOf(q);
  return category ? { tool: 'categorySpend', args: { period: periodOf(q), category } } : null;
};

/** First match wins, so the more specific questions come first. */
const RULES: Rule[] = [
  when(/مقایسه|نسبت به ماه|چرا .*(بیشتر|زیاد|کمتر)|(بیشتر|کمتر) شده|تغییر/, () => ({ tool: 'monthChange', args: {} })),
  when(/می ?تونم|می ?توانم|مجاز|سقف روزانه/, () => ({ tool: 'safeToSpend', args: {} })),
  when(/پیش ?بینی|آخر ماه/, () => ({ tool: 'forecast', args: {} })),
  when(/فروشگاه|مغازه|پذیرنده|کجاها/, () => ({ tool: 'topMerchants', args: { days: 90 } })),
  categoryRule,
  when(/بیشترین|کجا|کدوم دسته|کدام دسته/, q => ({ tool: 'topCategories', args: { period: periodOf(q), limit: 3 } })),
  when(/بررسی|نامشخص|ناشناس|پیامک/, () => ({ tool: 'reviewQueue', args: {} })),
  when(/انتقال|جابجایی|جابه ?جایی/, q => ({ tool: 'transfers', args: { period: periodOf(q) } })),
  when(/آخرین/, () => ({ tool: 'lastTransaction', args: {} })),
  when(/موجودی|پول دارم|چقدر پول/, () => ({ tool: 'balance', args: {} })),
  when(/درآمد|درامد|واریز|حقوق/, q => ({ tool: 'monthSummary', args: { period: periodOf(q), focus: 'income' } })),
  when(/پس ?انداز/, q => ({ tool: 'monthSummary', args: { period: periodOf(q), focus: 'savings' } })),
  when(/خرج|هزینه/, q => ({ tool: 'monthSummary', args: { period: periodOf(q), focus: 'expense' } })),
  when(/خلاصه|وضعیت|وضع مالی|اوضاع/, q => ({ tool: 'monthSummary', args: { period: periodOf(q), focus: 'overview' } })),
];

/** Offline, free intent matching. Returns null when the question needs a smarter reader. */
export function routeQuestion(question: string): ToolCall | null {
  const q = normalizeQuestion(question);
  if (!q) {
    return null;
  }
  for (const rule of RULES) {
    const call = rule(q);
    if (call) {
      return call;
    }
  }
  return null;
}
