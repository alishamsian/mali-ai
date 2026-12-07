import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { AssistantScreen } from './AssistantScreen';
import type { RootStackParamList } from '../../../app/navigation/types';
import { useFinanceStore } from '../../../store/finance/store';
import { emptySnapshot } from '../../../database/schema/snapshot';
import type { Transaction } from '../../../types/finance';

jest.mock('jalaliday', () => jest.requireActual('../../../../node_modules/jalaliday/src/dayjs/plugin.ts'));

const navigation = { navigate: jest.fn(), goBack: jest.fn() };
const date = '2026-10-15T10:00:00+03:30';
const lunch: Transaction = {
  id: 'lunch',
  userId: 'local-user',
  accountId: 'cash',
  type: 'purchase',
  direction: 'out',
  amountRial: 2_000_000,
  currency: 'IRR',
  categoryId: 'food',
  merchant: 'رستوران',
  transactionDate: date,
  source: 'manual',
  fingerprint: 'lunch',
  confidence: 1,
  isConfirmed: true,
  needsReview: false,
  createdAt: date,
  updatedAt: date,
};

function seed(update: (s: ReturnType<typeof emptySnapshot>) => void = () => undefined) {
  const s = emptySnapshot();
  s.settings.reducedMotion = true;
  s.settings.calendar = 'gregorian';
  s.profile.displayName = 'سارا';
  s.transactions = [lunch];
  update(s);
  useFinanceStore.setState({ snapshot: s, hydrated: true });
}

function show() {
  return render(
    <SafeAreaProvider
      initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 873 }, insets: { top: 24, left: 0, right: 0, bottom: 24 } }}>
      <AssistantScreen navigation={navigation as unknown as NativeStackNavigationProp<RootStackParamList>} />
    </SafeAreaProvider>,
  );
}

beforeAll(async () => {
  await useFinanceStore.getState().hydrate();
});
beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-10-20T12:00:00+03:30'));
  seed();
});
afterEach(() => {
  jest.useRealTimers();
});

test('greets by name and answers a suggestion with its card and a link', () => {
  show();
  expect(screen.getByText('سلام سارا، چی می‌خوای بدونی؟')).toBeTruthy();
  fireEvent.press(screen.getByText('بیشترین خرجم کجاست؟'));
  expect(screen.getByText(/بیشترین هزینهٔ این ماه در «خورد و خوراک»/)).toBeTruthy();
  fireEvent.press(screen.getByText('تحلیل کامل'));
  expect(navigation.navigate).toHaveBeenCalledWith('Analytics', { section: 'overview' });
});

test('sends a typed question, offers follow-ups, and starts over', () => {
  show();
  const send = screen.getByTestId('assistant-send');
  expect(send.props.accessibilityState.disabled).toBe(true);
  fireEvent.changeText(screen.getByTestId('assistant-input'), 'این ماه چقدر خرج کردم');
  fireEvent.press(screen.getByTestId('assistant-send'));
  expect(screen.getByText('این ماه چقدر خرج کردم')).toBeTruthy();
  expect(screen.getByText(/این ماه .* هزینه ثبت شده است/)).toBeTruthy();
  expect(screen.getByText('تا آخر ماه چقدر خرج می‌کنم؟')).toBeTruthy();
  fireEvent.press(screen.getByTestId('assistant-reset'));
  expect(screen.getByText('سلام سارا، چی می‌خوای بدونی؟')).toBeTruthy();
});

test('masks amounts while balances are hidden', () => {
  seed(s => {
    s.settings.hideBalances = true;
  });
  show();
  fireEvent.press(screen.getByText('این ماه چقدر خرج کردم؟'));
  expect(screen.getByText('این ماه •••• هزینه ثبت شده است.')).toBeTruthy();
  expect(screen.queryByText(/۲۰۰٬۰۰۰/)).toBeNull();
});

test('shows a thinking beat before the reply when motion is on', () => {
  seed(s => {
    s.settings.reducedMotion = false;
  });
  show();
  fireEvent.press(screen.getByText('این ماه چقدر خرج کردم؟'));
  expect(screen.getByLabelText('دارم حساب می‌کنم')).toBeTruthy();
  act(() => {
    jest.advanceTimersByTime(600);
  });
  expect(screen.queryByLabelText('دارم حساب می‌کنم')).toBeNull();
  expect(screen.getByText(/هزینه ثبت شده است/)).toBeTruthy();
});
