import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { emptySnapshot } from '../../../database/schema/snapshot';
import { useFinanceStore } from '../../../store/finance/store';
import type { Transaction } from '../../../types/finance';
import { formatCompactToman } from '../../../utils/currency/money';
import { BudgetsPanel } from './BudgetsPanel';

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback: () => void) => require('react').useEffect(callback, [callback]),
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
    expect(screen.getByText('۴۰٪')).toBeTruthy();
    expect(screen.getByText(formatCompactToman(6_000_000))).toBeTruthy();
    expect(screen.getByText('۱۰٪')).toBeTruthy();
  } finally {
    view.unmount();
    useFinanceStore.setState({ snapshot: previous });
    jest.useRealTimers();
  }
});
