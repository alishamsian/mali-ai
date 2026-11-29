import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { emptySnapshot } from '../../../database/schema/snapshot';
import { useFinanceStore } from '../../../store/finance/store';
import { fa } from '../../../i18n/fa';
import { QuickSetupScreen } from './QuickSetupScreen';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const navigation = { replace: jest.fn(), reset: jest.fn() };

beforeAll(async () => {
  await useFinanceStore.getState().hydrate();
});

beforeEach(() => {
  jest.clearAllMocks();
  useFinanceStore.setState({ snapshot: emptySnapshot() });
});

function renderSetup() {
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <QuickSetupScreen navigation={navigation as never} route={{ key: 'setup', name: 'QuickSetup' }} />
    </SafeAreaProvider>,
  );
}

it('opens manual entry with a clean ledger and saved preferences', () => {
  renderSetup();
  fireEvent.changeText(screen.getByPlaceholderText(fa.onboarding.namePlaceholder), 'علی');
  fireEvent.press(screen.getByRole('button', { name: fa.onboarding.startManually }));
  const { profile, settings, transactions, accounts } = useFinanceStore.getState().snapshot;
  expect(profile.displayName).toBe('علی');
  expect(settings).toMatchObject({ onboardingCompleted: true, guestPreviewDismissed: true, smsProcessingEnabled: false });
  expect(transactions).toHaveLength(0);
  expect(accounts).toHaveLength(0);
  expect(navigation.reset).toHaveBeenCalledWith({
    index: 1, routes: [{ name: 'Main' }, { name: 'AddTransaction', params: { mode: 'expense' } }],
  });
});

it('offers bank connection and an explicit example separately', () => {
  renderSetup();
  fireEvent.press(screen.getByRole('button', { name: fa.onboarding.start }));
  expect(navigation.replace).toHaveBeenCalledWith('SmsSetup');
  fireEvent.press(screen.getByRole('button', { name: fa.onboarding.tryExample }));
  expect(useFinanceStore.getState().snapshot.settings.guestPreviewActive).toBe(true);
});
