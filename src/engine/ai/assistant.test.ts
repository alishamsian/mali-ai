import { emptySnapshot } from '../../database/schema/snapshot';
import { fa } from '../../i18n/fa';
import type { Transaction } from '../../types/finance';
import { askAssistant, type ToolContext } from '.';

const now = new Date(2026, 9, 20, 12);

const tx = (id: string, amountRial: number, date: Date, extra: Partial<Transaction> = {}): Transaction => ({
  id,
  userId: 'u',
  accountId: 'bank',
  type: 'purchase',
  direction: 'out',
  amountRial,
  currency: 'IRR',
  categoryId: 'food',
  transactionDate: date.toISOString(),
  source: 'manual',
  fingerprint: id,
  confidence: 1,
  isConfirmed: true,
  needsReview: false,
  createdAt: date.toISOString(),
  updatedAt: date.toISOString(),
  ...extra,
});

function context(): ToolContext {
  const snapshot = emptySnapshot('u');
  snapshot.settings.calendar = 'gregorian';
  snapshot.transactions = [
    tx('salary', 100_000_000, new Date(2026, 9, 1, 9), {
      type: 'deposit',
      direction: 'in',
      categoryId: 'income',
    }),
    tx('lunch', 20_000_000, new Date(2026, 9, 5, 13), { merchant: 'رستوران' }),
    tx('taxi', 10_000_000, new Date(2026, 9, 10, 8), { categoryId: 'transport', merchant: 'اسنپ' }),
    tx('old-lunch', 5_000_000, new Date(2026, 8, 5, 13), { merchant: 'رستوران' }),
  ];
  return { snapshot, now, labels: fa.categories };
}

describe('askAssistant', () => {
  it('answers this month’s spending from this month only', () => {
    const answer = askAssistant('این ماه چقدر خرج کردم؟', context());
    expect(answer.status).toBe('answered');
    if (answer.status !== 'answered') {
      return;
    }
    expect(answer.fact).toMatchObject({ kind: 'monthSummary', expenseRial: 30_000_000, incomeRial: 100_000_000 });
    expect(answer.text).toContain('هزینه');
  });

  it('scopes a category to the asked month', () => {
    const answer = askAssistant('هزینه غذا ماه قبل', context());
    expect(answer.status === 'answered' && answer.fact).toMatchObject({
      kind: 'categorySpend',
      category: 'food',
      amountRial: 5_000_000,
      label: fa.categories.food,
    });
  });

  it('ranks categories largest first', () => {
    const answer = askAssistant('بیشترین خرجم کجاست', context());
    expect(answer.status === 'answered' && answer.fact).toMatchObject({
      kind: 'topCategories',
      rows: [{ category: 'food' }, { category: 'transport' }],
    });
    expect(answer.text).toContain(`«${fa.categories.food}»`);
  });

  it('says so instead of guessing when data is missing', () => {
    const ctx = context();
    ctx.snapshot.transactions = [];
    const answer = askAssistant('آخرین تراکنشم', ctx);
    expect(answer.status === 'answered' && answer.fact).toEqual({ kind: 'noData', topic: 'transactions' });
  });

  it('runs every routed tool without throwing on an empty snapshot', () => {
    const ctx = context();
    ctx.snapshot.transactions = [];
    const questions = [
      'پیش بینی آخر ماه', 'امروز چقدر میتونم خرج کنم', 'مقایسه با ماه قبل', 'کدوم فروشگاه',
      'موجودی', 'پیامک ناشناخته', 'انتقال‌ها', 'خلاصه وضعیت', 'پس انداز',
    ];
    for (const question of questions) {
      const answer = askAssistant(question, ctx);
      expect(answer.status).toBe('answered');
      expect(answer.text.length).toBeGreaterThan(0);
    }
  });

  it('separates empty and unrecognized questions', () => {
    expect(askAssistant('  ', context()).status).toBe('empty');
    expect(askAssistant('هوا فردا چطوره', context()).status).toBe('unrecognized');
  });
});
