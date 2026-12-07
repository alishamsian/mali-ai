import { Platform } from 'react-native';
import type { StorageDriver } from '../../database/drivers/localDb';
import type { CrashEntry } from './crashLog';

/**
 * Opt-in upload of the on-device crash log to the crash_reports table (insert-only for
 * clients). Only error text, stack and app/device version leave the phone; the message is
 * scrubbed so a parser error can never carry SMS text, amounts or card numbers.
 */

const SENT_KEY = 'mali.crashlog.sent.v1';
const MAX_MESSAGE = 300;

export type CrashReportRow = {
  occurred_at: string;
  kind: CrashEntry['kind'];
  fatal: boolean;
  message: string;
  stack: string | null;
  component_stack: string | null;
  scope: string | null;
  app_version: string;
  platform: string;
  os_version: string;
};

export type CrashInsert = (rows: CrashReportRow[]) => PromiseLike<{ error: unknown }>;

/** Persian/Arabic text and any run of 3+ digits are user data, never code: mask them. */
export function scrubCrashMessage(message: string): string {
  return message
    .replace(/[0-9\u06F0-\u06F9\u0660-\u0669]{3,}/g, '#')
    .replace(/[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]+/g, '…')
    .slice(0, MAX_MESSAGE);
}

export function toCrashReportRow(entry: CrashEntry, appVersion: string): CrashReportRow {
  return {
    occurred_at: entry.at,
    kind: entry.kind,
    fatal: entry.fatal,
    message: scrubCrashMessage(entry.message),
    stack: entry.stack ?? null,
    component_stack: entry.componentStack ?? null,
    scope: entry.scope ?? null,
    app_version: appVersion,
    platform: Platform.OS,
    os_version: String(Platform.Version),
  };
}

function lastSentAt(driver: StorageDriver): string {
  try {
    return driver.get(SENT_KEY) || '';
  } catch {
    return '';
  }
}

let inFlight: Promise<number> | null = null;

/**
 * Sends entries newer than the last successful upload. Returns how many were sent; never
 * throws, and a failed upload is retried on the next call.
 */
export function flushCrashReports(options: {
  driver: StorageDriver;
  entries: CrashEntry[];
  appVersion: string;
  insert: CrashInsert;
}): Promise<number> {
  if (inFlight) {
    return inFlight;
  }
  const run = async (): Promise<number> => {
    const { driver, entries, appVersion, insert } = options;
    const since = lastSentAt(driver);
    const pending = entries.filter(e => e.at > since);
    if (pending.length === 0) {
      return 0;
    }
    try {
      const { error } = await insert(pending.map(e => toCrashReportRow(e, appVersion)));
      if (error) {
        return 0;
      }
      const newest = pending.reduce((max, e) => (e.at > max ? e.at : max), since);
      driver.set(SENT_KEY, newest);
      return pending.length;
    } catch {
      return 0;
    }
  };
  inFlight = run().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

