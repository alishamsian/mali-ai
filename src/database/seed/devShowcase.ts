import type { CategoryId, FinancialAccount, Transaction } from '../../types/finance';
import type { FinanceSnapshot } from '../schema/snapshot';
import { tomanToRial } from '../../utils/currency/money';
import { DEMO_BUDGETS, DEMO_BUDGET_CATEGORIES } from './demo';

/**
 * Dev-only: a full, believable data set (three banks, cash, gold, dollars, eight weeks of
 * spending, a budget, loans, cheques, IOUs and net-worth history) so every card has something
 * to show. Loaded from the dev menu through the backup restore, so it can be undone.
 */
export function buildShowcase(base: FinanceSnapshot, now = new Date()): FinanceSnapshot {
  const at = (daysAgo: number, hour = 12, min = 10) => {
    const d = new Date(now);
    d.setDate(d.getDate() - daysAgo);
    d.setHours(hour, min, 0, 0);
    return d.toISOString();
  };
  const T = tomanToRial;
  const acc = (a: Partial<FinancialAccount> & Pick<FinancialAccount, 'id' | 'kind' | 'name' | 'balanceRial'>): FinancialAccount => ({
    userId: 'local-user',
    transactionCount: 0,
    createdAt: at(90),
    updatedAt: at(0),
    ...a,
  });
  const accounts: FinancialAccount[] = [
    acc({ id: 'sc_mellat', kind: 'bank', bankId: 'mellat', name: 'بانک ملت', cardLast4: '4218', balanceRial: T(38_400_000), assetClass: 'bank' }),
    acc({ id: 'sc_saman', kind: 'bank', bankId: 'saman', name: 'بانک سامان', cardLast4: '7731', balanceRial: T(16_900_000), assetClass: 'bank' }),
    acc({ id: 'sc_pasargad', kind: 'bank', bankId: 'pasargad', name: 'بانک پاسارگاد', cardLast4: '0952', balanceRial: T(6_250_000), assetClass: 'bank' }),
    acc({ id: 'sc_cash', kind: 'cash', name: 'کیف پول', balanceRial: T(2_300_000), assetClass: 'cash' }),
    acc({ id: 'sc_gold', kind: 'asset', assetId: 'gold_gram', name: 'طلای آب‌شده', quantity: 12, unitPriceRial: T(7_850_000), balanceRial: T(94_200_000), costBasisRial: T(81_000_000), assetClass: 'gold' }),
    acc({ id: 'sc_usd', kind: 'asset', assetId: 'usd', name: 'دلار', quantity: 400, unitPriceRial: T(98_000), balanceRial: T(39_200_000), costBasisRial: T(41_600_000), assetClass: 'currency' }),
  ];

  const tx: Transaction[] = [];
  let n = 0;
  const add = (daysAgo: number, hour: number, toman: number, dir: 'in' | 'out', categoryId: CategoryId, merchant: string, accountId = 'sc_mellat') => {
    n++;
    tx.push({
      id: `sc_tx_${n}`,
      userId: 'local-user',
      accountId,
      type: dir === 'in' ? 'deposit' : 'purchase',
      direction: dir,
      amountRial: T(toman),
      currency: 'IRR',
      merchant,
      description: merchant,
      categoryId,
      transactionDate: at(daysAgo, hour, (n * 7) % 60),
      source: accountId === 'sc_cash' ? 'manual' : 'android_sms',
      fingerprint: `sc_${n}`,
      confidence: 1,
      isConfirmed: true,
      needsReview: false,
      createdAt: at(daysAgo, hour),
      updatedAt: at(daysAgo, hour),
    });
  };
  const daily: [number, number, CategoryId, string, string][] = [
    [8, 95_000, 'food', 'کافه لمیز', 'sc_saman'],
    [13, 340_000, 'food', 'رستوران', 'sc_mellat'],
    [18, 120_000, 'transport', 'اسنپ', 'sc_saman'],
    [20, 780_000, 'shopping', 'هایپراستار', 'sc_mellat'],
  ];
  for (let d = 56; d >= 0; d--) {
    daily.forEach(([hour, toman, cat, merchant, account], i) => {
      if (d === 0 && hour > now.getHours()) {
        return;
      }
      if ((d + i) % 3 === 2) {
        return;
      }
      add(d, hour, Math.round(toman * (0.6 + ((d * 7 + i * 13) % 10) / 10)), 'out', cat, merchant, account);
    });
    if (d % 30 === 3) {
      add(d, 10, 42_000_000, 'in', 'income', 'واریز حقوق');
    }
    if (d % 30 === 5) {
      add(d, 11, 9_500_000, 'out', 'housing', 'اجاره خانه');
    }
    if (d % 9 === 4) {
      add(d, 19, 260_000, 'out', 'food', 'نانوایی', 'sc_cash');
    }
  }

  const history = Array.from({ length: 91 }, (_, i) => {
    const days = 90 - i;
    const assets = T(180_000_000 + i * 160_000 + Math.sin(i / 6) * 2_400_000);
    const liabilities = 0;
    return { date: at(days, 23), assetsRial: assets, liabilitiesRial: liabilities, netWorthRial: assets - liabilities };
  });

  return {
    ...base,
    accounts,
    transactions: tx.reverse(),
    // Fresh ids: start-up strips anything carrying the old demo ids.
    budgets: DEMO_BUDGETS.map(b => ({ ...b, id: 'sc_budget', createdAt: at(30) })),
    budgetCategories: DEMO_BUDGET_CATEGORIES.map(c => ({ ...c, id: `sc_${c.id}`, budgetId: 'sc_budget' })),
    netWorthHistory: history,
    installmentPlans: [
      { id: 'sc_loan', kind: 'loan', title: 'وام خرید خودرو', lender: 'بانک ملت', installmentRial: T(4_200_000), totalCount: 24, firstDueDate: at(150, 9), principalRial: T(90_000_000), payments: [0, 1, 2, 3, 4].map(i => ({ index: i, paidAt: at(150 - i * 30, 10), amountRial: T(4_200_000) })), createdAt: at(150), updatedAt: at(1) },
    ],
    cheques: [
      { id: 'sc_ch1', direction: 'issued', amountRial: T(12_000_000), dueDate: at(-9, 9), counterparty: 'صاحب‌خانه', bankName: 'بانک سامان', status: 'pending', createdAt: at(20), updatedAt: at(20) },
      { id: 'sc_ch2', direction: 'received', amountRial: T(6_500_000), dueDate: at(-14, 9), counterparty: 'شرکت آرین', status: 'pending', createdAt: at(10), updatedAt: at(10) },
    ],
    debts: [
      { id: 'sc_d1', person: 'رضا', direction: 'lent', amountRial: T(3_000_000), date: at(25), settlements: [], createdAt: at(25), updatedAt: at(25) },
      { id: 'sc_d2', person: 'علی', direction: 'borrowed', amountRial: T(1_500_000), date: at(12), settlements: [], createdAt: at(12), updatedAt: at(12) },
    ],
  };
}
