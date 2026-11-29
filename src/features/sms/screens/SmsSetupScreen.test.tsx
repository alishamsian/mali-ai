import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { emptySnapshot } from '../../../database/schema/snapshot';
import { useFinanceStore } from '../../../store/finance/store';
import { fa } from '../../../i18n/fa';
import { detectBanksQuickly, importBankSms, importInBackground } from '../import/historyImport';
import { requestSmsPermission } from '../native/SmsModule';
import { SmsSetupScreen } from './SmsSetupScreen';

jest.mock('../import/historyImport', () => ({
  detectBanksQuickly: jest.fn(),
  importBankSms: jest.fn(),
  importInBackground: jest.fn(),
  initialImportWindow: () => ({
    currentFromMs: Date.parse('2026-11-01T00:00:00Z'),
    historyFromMs: Date.parse('2026-09-01T00:00:00Z'),
  }),
}));

jest.mock('../native/SmsModule', () => ({
  ...jest.requireActual('../native/SmsModule'),
  requestSmsPermission: jest.fn(),
}));

const navigation = { reset: jest.fn(), navigate: jest.fn() };
const bank = {
  bankId: 'mellat', sender: '9909', senderDisplay: '9909', transactionCount: 4, totalCount: 5,
  lastAt: '2026-11-15T00:00:00Z',
};
const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

beforeAll(async () => {
  await useFinanceStore.getState().hydrate();
});

beforeEach(() => {
  jest.resetAllMocks();
  jest.replaceProperty(Platform, 'OS', 'android');
  useFinanceStore.setState({ snapshot: emptySnapshot() });
});

afterEach(() => {
  jest.restoreAllMocks();
});

function showSetup() {
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SmsSetupScreen navigation={navigation as never} route={{ key: 'sms', name: 'SmsSetup' }} />
    </SafeAreaProvider>,
  );
}

it('distinguishes a failed scan from a successful scan with no matches', async () => {
  jest.mocked(requestSmsPermission).mockResolvedValue(true);
  jest.mocked(detectBanksQuickly).mockRejectedValueOnce(new Error('inbox')).mockResolvedValueOnce([]);
  showSetup();
  fireEvent.press(screen.getByRole('button', { name: fa.smsSetup.allow }));
  expect(await screen.findByText(fa.health.scanFailed)).toBeTruthy();
  expect(screen.queryByText(fa.smsSetup.noneTitle)).toBeNull();
  fireEvent.press(screen.getByRole('button', { name: fa.smsSetup.retry }));
  expect(await screen.findByText(fa.smsSetup.noneTitle)).toBeTruthy();
  expect(useFinanceStore.getState().snapshot.settings.smsProcessingEnabled).toBe(false);
});

it('previews the range and resumes the same import after a pause', async () => {
  jest.mocked(requestSmsPermission).mockResolvedValue(true);
  jest.mocked(detectBanksQuickly).mockResolvedValue([bank]);
  let finish: (() => void) | undefined;
  jest.mocked(importBankSms).mockImplementationOnce(args => new Promise(resolve => {
    finish = () => resolve({ created: 1, review: 0, total: 4, paused: Boolean(args.shouldPause?.()) });
  })).mockResolvedValueOnce({ created: 2, review: 1, total: 4, paused: false });
  showSetup();
  fireEvent.press(screen.getByRole('button', { name: fa.smsSetup.allow }));
  expect(await screen.findByText(fa.smsSetup.pickTitle)).toBeTruthy();
  expect(screen.getByText(/بازهٔ ورود پیامک‌ها/)).toBeTruthy();
  expect(screen.getByText(fa.sms.dedicatedCoverage)).toBeTruthy();
  fireEvent.press(screen.getByRole('button', { name: /ثبت تراکنش‌های سه ماه اخیر/ }));
  fireEvent.press(screen.getByRole('button', { name: fa.smsSetup.pause }));
  finish?.();
  expect(await screen.findByText(fa.smsSetup.pausedTitle)).toBeTruthy();
  expect(importInBackground).not.toHaveBeenCalled();
  fireEvent.press(screen.getByRole('button', { name: fa.smsSetup.resume }));
  await waitFor(() => expect(screen.getByText(fa.smsSetup.doneTitle)).toBeTruthy());
  const [first, second] = jest.mocked(importBankSms).mock.calls.map(([args]) => args);
  expect(second).toMatchObject({ fromMs: first.fromMs, toMs: first.toMs, senders: ['9909'] });
  expect(importInBackground).toHaveBeenCalledTimes(1);
});
