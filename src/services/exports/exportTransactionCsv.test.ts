import { NativeModules, Platform } from 'react-native';
import { appToast } from '../../components/ui/AppAlert';
import { fa } from '../../i18n/fa';
import type { Transaction } from '../../types/finance';
import { exportTransactionCsv } from './exportTransactionCsv';

jest.mock('../../components/ui/AppAlert', () => ({ appToast: jest.fn() }));

it('writes real entries to a local-date CSV and reports completion after a successful save', async () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 10, 30, 0, 15));
  jest.replaceProperty(Platform, 'OS', 'android');
  const previous = NativeModules.BackupDocuments;
  const saveCsv = jest.fn().mockResolvedValue(true);
  NativeModules.BackupDocuments = { saveCsv };
  const tx = {
    id: 'real', fingerprint: 'real', transactionDate: '2026-11-29T21:00:00Z',
    type: 'purchase', direction: 'out', amountRial: 12_450, categoryId: 'food',
    source: 'manual', confidence: 1, accountId: 'a',
  } as Transaction;
  try {
    await exportTransactionCsv([tx, { ...tx, id: 'guest_1' }], [{ id: 'a', name: 'نقد' }]);
    expect(saveCsv).toHaveBeenCalledWith(
      'poolet-transactions-2026-11-30.csv',
      expect.stringContaining('12450'),
    );
    expect(saveCsv.mock.calls[0][1]).not.toContain('guest_1');
    expect(appToast).toHaveBeenCalledWith(fa.csv.saved);
  } finally {
    NativeModules.BackupDocuments = previous;
    jest.restoreAllMocks();
    jest.useRealTimers();
  }
});
