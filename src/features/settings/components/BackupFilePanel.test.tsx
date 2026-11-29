import React from 'react';
import { NativeModules, Platform } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { emptySnapshot } from '../../../database/schema/snapshot';
import { fa } from '../../../i18n/fa';
import { buildSanitizedBackup } from '../../../services/security/backup';
import { clearBackupDocument } from '../../../services/security/backupDocuments';
import { useFinanceStore } from '../../../store/finance/store';
import { BackupFilePanel } from './BackupFilePanel';

jest.mock('../../../services/security/backupCrypto', () => ({
  ...jest.requireActual('../../../services/security/backupCrypto'),
  encryptSnapshotBackup: () => '{"format":"mali-backup-encrypted","ciphertext":"example"}',
}));

const native = { open: jest.fn(), save: jest.fn() };
const os = Platform.OS;
const copy = fa.settings;

beforeAll(async () => {
  Platform.OS = 'android';
  NativeModules.BackupDocuments = native;
  await useFinanceStore.getState().hydrate();
});
afterAll(() => {
  Platform.OS = os;
  delete NativeModules.BackupDocuments;
});
beforeEach(() => {
  clearBackupDocument();
  native.open.mockReset();
  native.save.mockReset();
  useFinanceStore.setState({ snapshot: emptySnapshot(), backupRestorePointAvailable: false });
  useFinanceStore.getState().persist();
});

const tap = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const enterExportPasswords = () => {
  fireEvent.changeText(screen.getByLabelText(copy.backupPasswordExport), 'long password');
  fireEvent.changeText(screen.getByLabelText(copy.backupPasswordConfirm), 'long password');
};

test('canceling or failing to save leaves the date alone, a confirmed write updates it', async () => {
  native.save
    .mockResolvedValueOnce(null)
    .mockRejectedValueOnce({ code: 'backup-file-size' })
    .mockResolvedValueOnce(true);
  render(<BackupFilePanel />);
  enterExportPasswords();
  tap(copy.exportFullBackup);
  await waitFor(() =>
    expect(screen.getByLabelText(copy.backupPasswordExport).props.value).toBe(''),
  );
  expect(useFinanceStore.getState().snapshot.settings.lastBackupFileAt).toBeUndefined();

  enterExportPasswords();
  tap(copy.exportFullBackup);
  await screen.findByText(copy.backupFileTooLarge);
  expect(useFinanceStore.getState().snapshot.settings.lastBackupFileAt).toBeUndefined();

  enterExportPasswords();
  tap(copy.exportFullBackup);
  await waitFor(() =>
    expect(useFinanceStore.getState().snapshot.settings.lastBackupFileAt).toBeDefined(),
  );
  expect(native.save).toHaveBeenLastCalledWith(
    expect.stringMatching(/\.json$/),
    expect.stringContaining('mali-backup-encrypted'),
  );
});

test('the picker result survives an app lock remount and opens a read-only preview before replacement', async () => {
  let finishOpen: (value: { name: string; text: string }) => void = () => {};
  native.open.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finishOpen = resolve;
      }),
  );
  const first = render(<BackupFilePanel />);
  tap(copy.restoreBackupHint);
  first.unmount();

  const archive = emptySnapshot();
  archive.profile.displayName = 'پس از بازیابی';
  await act(async () => {
    finishOpen({ name: 'polt.json', text: JSON.stringify(buildSanitizedBackup(archive)) });
  });
  render(<BackupFilePanel />);
  expect(screen.getByText('polt.json')).toBeTruthy();
  tap(copy.restoreInspect);
  expect(await screen.findByText(copy.restorePreview)).toBeTruthy();
  expect(useFinanceStore.getState().snapshot.profile.displayName).toBe('');

  tap(copy.restoreConfirm);
  expect(useFinanceStore.getState().snapshot.profile.displayName).toBe('پس از بازیابی');
  tap(copy.restoreUndo);
  tap(fa.common.confirm);
  expect(useFinanceStore.getState().snapshot.profile.displayName).toBe('');
});
