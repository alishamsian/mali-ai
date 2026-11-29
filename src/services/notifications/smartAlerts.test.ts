import { NativeModules, Platform } from 'react-native';
import { emptySnapshot } from '../../database/schema/snapshot';
import { useFinanceStore } from '../../store/finance/store';

const native = { setPrivacy: jest.fn(), cancelAll: jest.fn(), show: jest.fn(), replaceScheduled: jest.fn(async (_items: { body: string }[]) => 0) };
Object.defineProperty(Platform, 'OS', { value: 'android' });
Object.defineProperty(Platform, 'Version', { value: 32 });
NativeModules.LocalNotifier = native;
const { runSmartAlerts, watchSmartAlerts } = require('./smartAlerts') as typeof import('./smartAlerts');

beforeAll(async () => { await useFinanceStore.getState().hydrate(); });

beforeEach(() => {
  jest.clearAllMocks();
  const snapshot = emptySnapshot();
  snapshot.settings.onboardingCompleted = true;
  useFinanceStore.setState({ snapshot, hydrated: true });
});

it('redacts scheduled reminders passed to Android', async () => {
  const snapshot = useFinanceStore.getState().snapshot;
  snapshot.settings.hideBalances = true;
  snapshot.cheques = [{ id: 'c', direction: 'issued', amountRial: 5_000_000, counterparty: 'secret person', status: 'pending', dueDate: new Date(Date.now() + 3 * 86400000).toISOString(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }];
  await runSmartAlerts();
  expect(native.setPrivacy).toHaveBeenCalledWith(true);
  const reminders = native.replaceScheduled.mock.calls[0][0] as { body: string }[];
  expect(reminders.length).toBeGreaterThan(0);
  expect(reminders.every(r => r.body === 'برای مشاهده جزئیات، برنامه را باز کنید.')).toBe(true);
});

it('updates Android privacy immediately when hiding or locking, before the debounce', () => {
  jest.useFakeTimers();
  const stop = watchSmartAlerts();
  try {
    const snapshot = useFinanceStore.getState().snapshot;
    useFinanceStore.setState({ snapshot: { ...snapshot, settings: { ...snapshot.settings, hideBalances: true } } });
    expect(native.setPrivacy).toHaveBeenLastCalledWith(true);
    expect(native.replaceScheduled).not.toHaveBeenCalled();
    useFinanceStore.setState({ snapshot: { ...snapshot, settings: { ...snapshot.settings, appLockEnabled: true } } });
    expect(native.setPrivacy).toHaveBeenLastCalledWith(true);
  } finally {
    stop();
    jest.useRealTimers();
  }
});

it('clears delivered and scheduled notifications when notifications are disabled', async () => {
  useFinanceStore.getState().snapshot.settings.notificationsEnabled = false;
  await runSmartAlerts();
  expect(native.cancelAll).toHaveBeenCalled();
  expect(native.replaceScheduled).toHaveBeenCalledWith([]);
  expect(native.show).not.toHaveBeenCalled();
});
