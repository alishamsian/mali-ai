import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { emptySnapshot } from '../../../database/schema/snapshot';
import { useFinanceStore } from '../../../store/finance/store';
import { fa } from '../../../i18n/fa';
import { ObligationsScreen } from './ObligationsScreen';

jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }), useRoute: () => ({ params: undefined }) }));

beforeAll(async () => { await useFinanceStore.getState().hydrate(); });
afterEach(cleanup);

it('masks amounts across all obligation tabs and responds to the global privacy toggle', () => {
  const s = emptySnapshot();
  const stamp = new Date().toISOString();
  const dueDate = new Date(Date.now() + 86400000).toISOString();
  s.settings.hideBalances = false;
  s.settings.reducedMotion = true;
  s.cheques = [{ id: 'cheque', direction: 'issued', amountRial: 1_000_000, dueDate, counterparty: 'آزمایشی', status: 'pending', createdAt: stamp, updatedAt: stamp }];
  s.debts = [{ id: 'debt', direction: 'borrowed', person: 'دوست', amountRial: 3_000_000, date: stamp, dueDate, settlements: [], createdAt: stamp, updatedAt: stamp }];
  s.installmentPlans = [{ id: 'plan', kind: 'loan', title: 'وام', installmentRial: 2_000_000, totalCount: 12, firstDueDate: dueDate, payments: [], createdAt: stamp, updatedAt: stamp }];
  useFinanceStore.setState({ snapshot: s });
  render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 873 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}><ObligationsScreen /></SafeAreaProvider>);
  expect(screen.getAllByText(/۱۰۰٬۰۰۰/).length).toBeGreaterThan(0);
  act(() => useFinanceStore.getState().updateSettings({ hideBalances: true }));
  const labels = [fa.obligations.tabPlans, fa.obligations.tabCheques, fa.obligations.tabDebtsShort, fa.obligations.tabBalance, fa.obligations.tabDues];
  for (const label of labels) {
    fireEvent.press(screen.getByText(label));
    expect(screen.queryAllByText(/(?:۱۰۰٬۰۰۰|۲۰۰٬۰۰۰|۳۰۰٬۰۰۰|۲٬۴۰۰٬۰۰۰)/)).toHaveLength(0);
    expect(screen.getAllByText('••••').length).toBeGreaterThan(0);
  }
});
