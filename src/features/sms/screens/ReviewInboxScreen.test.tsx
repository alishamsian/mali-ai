import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ReviewInboxScreen } from './ReviewInboxScreen';
import { useFinanceStore } from '../../../store/finance/store';
import { fa } from '../../../i18n/fa';
import { emptySnapshot } from '../../../database/schema/snapshot';
import type { FinancialAccount, Transaction } from '../../../types/finance';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const navigation = { goBack: jest.fn(), navigate: jest.fn() } as never;
const state = () => useFinanceStore.getState();
const find = (id: string) => state().snapshot.transactions.find(t => t.id === id);

function reviewTx(id: string, merchant: string, amountRial: number): Transaction {
  const now = new Date().toISOString();
  return {
    id,
    userId: 'local-user',
    accountId: 'acc_review',
    type: 'purchase',
    direction: 'out',
    amountRial,
    currency: 'IRR',
    merchant,
    categoryId: 'other',
    transactionDate: now,
    source: 'android_sms',
    sourceSmsId: id,
    fingerprint: `fp-${id}`,
    confidence: 0.4,
    isConfirmed: false,
    needsReview: true,
    createdAt: now,
    updatedAt: now,
  };
}

function renderInbox() {
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ReviewInboxScreen navigation={navigation} />
    </SafeAreaProvider>,
  );
}

beforeAll(async () => {
  await state().hydrate();
});

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  useFinanceStore.setState({ snapshot: emptySnapshot() });
  state().upsertAccount(reviewAccount('acc_review'));
});

function reviewAccount(id: string, balanceRial = 0, cardLast4?: string): FinancialAccount {
  const at = new Date().toISOString();
  return {
    id, userId: 'local-user', name: id, kind: 'bank', bankId: 'mellat', cardLast4,
    balanceRial, transactionCount: 0, createdAt: at, updatedAt: at,
  };
}

afterEach(() => {
  jest.useRealTimers();
});

describe('ReviewInboxScreen', () => {
  it('confirms one item and undo puts it back in review', () => {
    state().addTransaction(reviewTx('rv_1', 'نانوایی سنگک', 31_000));
    renderInbox();
    expect(screen.getByText('نانوایی سنگک')).toBeTruthy();

    fireEvent.press(screen.getByLabelText(new RegExp(`^${fa.sms.confirm}: نانوایی سنگک`)));
    expect(find('rv_1')).toMatchObject({ isConfirmed: true, needsReview: false });
    expect(screen.getByText(fa.sms.confirmedToast)).toBeTruthy();

    fireEvent.press(screen.getByText(fa.sms.undo));
    expect(find('rv_1')).toMatchObject({ isConfirmed: false, needsReview: true });
  });

  it('delete removes the item and undo restores it', () => {
    state().addTransaction(reviewTx('rv_2', 'کافه نادری', 64_000));
    renderInbox();
    const deleteButtons = screen.getAllByLabelText(fa.transactions.delete);
    fireEvent.press(deleteButtons[0]);
    expect(find('rv_2')).toBeUndefined();

    fireEvent.press(screen.getByText(fa.sms.undo));
    expect(find('rv_2')).toBeDefined();
  });

  it('confirms only explicitly selected eligible rows and can undo the batch', () => {
    state().addTransaction({ ...reviewTx('rv_1', 'یکی', 31_000), confidence: 0.83 });
    state().addTransaction({ ...reviewTx('rv_2', 'دومی', 64_000), confidence: 0.83 });
    state().addTransaction({ ...reviewTx('rv_3', 'مبلغ مبهم', 99_000), type: 'unknown' });
    renderInbox();
    fireEvent.press(screen.getByText(fa.sms.chooseReviewItems));
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    fireEvent.press(screen.getByRole('checkbox', { name: 'انتخاب یکی برای تأیید گروهی' }));
    fireEvent.press(screen.getByText('تأیید ۱ مورد'));
    expect(find('rv_1')).toMatchObject({ isConfirmed: true, needsReview: false });
    expect(find('rv_2')?.needsReview).toBe(true);
    expect(find('rv_3')?.needsReview).toBe(true);
    fireEvent.press(screen.getByText(fa.sms.undo));
    expect(find('rv_1')).toMatchObject({ isConfirmed: false, needsReview: true, confidence: 0.83 });

    fireEvent.press(screen.getByText(fa.sms.chooseReviewItems));
    fireEvent.press(screen.getByRole('checkbox', { name: 'انتخاب دومی برای تأیید گروهی' }));
    fireEvent.press(screen.getByText('تأیید ۱ مورد'));

    act(() => {
      jest.advanceTimersByTime(60_000);
    });
    expect(screen.queryByText(fa.sms.undo)).toBeNull();
  });

  it('moves an ambiguous bank observation to a compatible account and restores both balances on undo', () => {
    state().upsertAccount(reviewAccount('acc_sms_mellat_main'));
    state().upsertAccount(reviewAccount('own_mellat', 70_000, '2345'));
    const tx = {
      ...reviewTx('bank-ambiguity', 'پرداخت', 5_000),
      accountId: 'acc_sms_mellat_main',
      balanceAfterRial: 65_000,
    };
    state().addTransaction(tx);
    const balance = (id: string) => state().snapshot.accounts.find(account => account.id === id)?.balanceRial;
    const undo = state().moveReviewedSms(tx.id, 'own_mellat');
    expect(undo).toBeDefined();
    expect(find(tx.id)).toMatchObject({ accountId: 'own_mellat', smsAccountReviewed: true });
    expect(balance('own_mellat')).toBe(65_000);
    expect(balance('acc_sms_mellat_main')).toBe(0);
    expect(undo?.()).toBe(true);
    expect(find(tx.id)?.accountId).toBe('acc_sms_mellat_main');
    expect(balance('own_mellat')).toBe(70_000);
    expect(balance('acc_sms_mellat_main')).toBe(65_000);
  });
});
