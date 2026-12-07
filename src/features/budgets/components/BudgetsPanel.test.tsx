import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { emptySnapshot } from '../../../database/schema/snapshot';
import { useFinanceStore } from '../../../store/finance/store';
import type { Transaction } from '../../../types/finance';
import { formatCompactToman } from '../../../utils/currency/money';
import { BudgetsPanel } from './BudgetsPanel';

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback: () => void) => require('react').useEffect(callback, [callback]),
  useNavigation: () => ({ navigate: jest.fn() }),
}));

test('the monthly remainder includes spending in categories without their own limit', () => {
  jest.useFakeTimers();
  const previous = useFinanceStore.getState().snapshot;
  const now = new Date(2026, 9, 20, 12);
  jest.setSystemTime(now);
  const at = now.toISOString();
  const data = emptySnapshot('u');
  data.settings.calendar = 'gregorian';
  data.settings.financialMonthStartDay = 10;
  data.budgets = [{
    id: 'b', userId: 'u', period: 'monthly', year: 2026, totalLimitRial: 0, createdAt: at,
  }];
  data.budgetCategories = [{ id: 'food', budgetId: 'b', categoryId: 'food', limitRial: 10_000_000 }];
  const purchase: Transaction = {
    id: 'food', userId: 'u', accountId: 'a', type: 'purchase', direction: 'out', currency: 'IRR',
    categoryId: 'food', amountRial: 1_000_000, transactionDate: at, source: 'manual',
    fingerprint: 'food', confidence: 1, isConfirmed: true, needsReview: false,
    createdAt: at, updatedAt: at,
  };
  data.transactions = [
    purchase,
    { ...purchase, id: 'other', fingerprint: 'other', categoryId: 'other', amountRial: 3_000_000 },
  ];
  useFinanceStore.setState({ snapshot: data });
  const view = render(<BudgetsPanel />);
  try {
    // 10M limit − (1M food + 3M unbudgeted) leaves 6M for the month…
    expect(screen.getByText(new RegExp(`${formatCompactToman(6_000_000)} مانده از`))).toBeTruthy();
    // …while the food row only counts its own 1M.
    expect(screen.getByText(`${formatCompactToman(9_000_000)} مانده`)).toBeTruthy();
  } finally {
    view.unmount();
    useFinanceStore.setState({ snapshot: previous });
    jest.useRealTimers();
  }
});
