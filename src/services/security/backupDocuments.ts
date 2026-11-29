import { NativeModules, Platform } from 'react-native';

export const MAX_BACKUP_BYTES = 32 * 1024 * 1024;

export type BackupDocument = { name: string | null; text: string };
type BackupDocumentError = 'size' | 'io';
type BackupDocumentsModule = {
  open(): Promise<BackupDocument | null>;
  save(name: string, encrypted: string): Promise<true | null>;
};

type BackupDocumentState = {
  working: 'open' | 'save' | null;
  selected: BackupDocument | null;
  error: BackupDocumentError | null;
};

let state: BackupDocumentState = { working: null, selected: null, error: null };
const listeners = new Set<() => void>();

const getModule = (): BackupDocumentsModule | undefined =>
  Platform.OS === 'android' ? NativeModules.BackupDocuments : undefined;

export const backupDocumentsAvailable = () => Boolean(getModule());
export const getBackupDocumentState = () => state;

export function subscribeBackupDocuments(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function publish(patch: Partial<BackupDocumentState>) {
  state = { ...state, ...patch };
  listeners.forEach(listener => listener());
}

function errorType(error: unknown): BackupDocumentError {
  return (error as { code?: string } | null)?.code === 'backup-file-size' ? 'size' : 'io';
}

export function clearBackupDocument() {
  publish({ selected: null, error: null });
}

/**
 * Android's picker backgrounds the activity, so the app PIN can unmount the screen mid-pick.
 * Keep the result in this in-memory session so the newly unlocked screen can finish the flow.
 */
export async function pickBackupDocument(): Promise<void> {
  const native = getModule();
  if (!native || state.working) {
    return;
  }
  publish({ working: 'open', error: null });
  try {
    const selected = await native.open();
    if (selected) {
      publish({ selected });
    }
  } catch (error) {
    publish({ error: errorType(error) });
  } finally {
    publish({ working: null });
  }
}

export async function saveBackupDocument(name: string, encrypted: string): Promise<boolean> {
  const native = getModule();
  if (!native || state.working) {
    return false;
  }
  if (encrypted.length > MAX_BACKUP_BYTES) {
    publish({ error: 'size' });
    return false;
  }
  publish({ working: 'save', error: null });
  try {
    return (await native.save(name, encrypted)) === true;
  } catch (error) {
    publish({ error: errorType(error) });
    return false;
  } finally {
    publish({ working: null });
  }
}
