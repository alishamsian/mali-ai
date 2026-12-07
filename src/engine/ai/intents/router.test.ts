import { normalizeQuestion, routeQuestion } from './router';

describe('normalizeQuestion', () => {
  it('unifies Arabic letters, digits, half-spaces and punctuation', () => {
    expect(normalizeQuestion('  پس‌انداز ماه ۱۲ چيه؟ ')).toBe('پس انداز ماه 12 چیه');
  });
});

describe('routeQuestion', () => {
  it.each([
    ['این ماه چقدر خرج کردم؟', { tool: 'monthSummary', args: { period: 'current', focus: 'expense' } }],
    ['درآمد ماه قبل چقدر بود', { tool: 'monthSummary', args: { period: 'previous', focus: 'income' } }],
    ['پس‌انداز این ماه', { tool: 'monthSummary', args: { period: 'current', focus: 'savings' } }],
    ['وضعیت مالیم چطوره', { tool: 'monthSummary', args: { period: 'current', focus: 'overview' } }],
    ['هزینه غذا ماه پیش', { tool: 'categorySpend', args: { period: 'previous', category: 'food' } }],
    ['امروز نون گرفتم چقدر شد', { tool: 'categorySpend', args: { period: 'current', category: 'food' } }],
    ['بیشترین خرجم کجا بوده', { tool: 'topCategories', args: { period: 'current', limit: 3 } }],
    ['از کدوم فروشگاه بیشتر خرید کردم', { tool: 'topMerchants', args: { days: 90 } }],
    ['تا آخر ماه چقدر خرج می‌کنم', { tool: 'forecast', args: {} }],
    ['امروز چقدر میتونم خرج کنم', { tool: 'safeToSpend', args: {} }],
    ['تا آخر ماه چقدر می‌تونم خرج کنم', { tool: 'safeToSpend', args: {} }],
    ['نسبت به ماه قبل چطور بودم', { tool: 'monthChange', args: {} }],
    ['چرا این ماه خرجم بیشتر شده', { tool: 'monthChange', args: {} }],
    ['موجودی حساب‌هام', { tool: 'balance', args: {} }],
    ['چند تا پیامک ناشناخته دارم', { tool: 'reviewQueue', args: {} }],
    ['انتقال‌های این ماه', { tool: 'transfers', args: { period: 'current' } }],
    ['آخرین تراکنشم چی بود', { tool: 'lastTransaction', args: {} }],
  ])('%s', (question, expected) => {
    expect(routeQuestion(question)).toEqual(expected);
  });

  it('does not read «نان» inside another word as food', () => {
    expect(routeQuestion('هزینه کارکنان این ماه')).toEqual({
      tool: 'monthSummary',
      args: { period: 'current', focus: 'expense' },
    });
  });

  it('returns null for empty or unknown questions', () => {
    expect(routeQuestion('   ')).toBeNull();
    expect(routeQuestion('هوا فردا چطوره')).toBeNull();
  });
});
