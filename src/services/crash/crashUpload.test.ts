import type { StorageDriver } from '../../database/drivers/localDb';
import type { CrashEntry } from './crashLog';
import { flushCrashReports, scrubCrashMessage, type CrashReportRow } from './crashUpload';

const memoryDriver = (): StorageDriver => {
  const map = new Map<string, string>();
  return {
    get: (key: string) => map.get(key) ?? null,
    set: (key: string, value: string) => void map.set(key, value),
  } as unknown as StorageDriver;
};

const entry = (at: string, message = 'TypeError: x is undefined'): CrashEntry => ({
  at,
  kind: 'global',
  fatal: false,
  message,
});

describe('scrubCrashMessage', () => {
  it('masks Persian text and long digit runs', () => {
    expect(scrubCrashMessage('Error: بانک ملت مبلغ 1500000 ریال card 6037991234567890')).toBe(
      'Error: … … … # … card #',
    );
    expect(scrubCrashMessage('Error: مبلغ ۱۲۳۴۵')).toBe('Error: … #');
  });

  it('keeps ordinary developer messages', () => {
    expect(scrubCrashMessage('TypeError: undefined is not an object (evaluating a.b)')).toBe(
      'TypeError: undefined is not an object (evaluating a.b)',
    );
  });
});

describe('flushCrashReports', () => {
  it('uploads only entries newer than the last successful upload', async () => {
    const driver = memoryDriver();
    const sent: CrashReportRow[][] = [];
    const insert = async (rows: CrashReportRow[]) => {
      sent.push(rows);
      return { error: null };
    };
    const first = [entry('2026-12-01T10:00:00.000Z'), entry('2026-12-01T11:00:00.000Z')];
    await expect(flushCrashReports({ driver, entries: first, appVersion: '1.25.0', insert })).resolves.toBe(2);
    const second = [...first, entry('2026-12-02T09:00:00.000Z', 'Error: مبلغ 250000')];
    await expect(flushCrashReports({ driver, entries: second, appVersion: '1.25.0', insert })).resolves.toBe(1);
    expect(sent[1]).toHaveLength(1);
    expect(sent[1][0].message).toBe('Error: … #');
    expect(sent[1][0].app_version).toBe('1.25.0');
  });

  it('keeps entries pending when the insert fails', async () => {
    const driver = memoryDriver();
    const entries = [entry('2026-12-01T10:00:00.000Z')];
    const failing = async () => ({ error: new Error('offline') });
    await expect(flushCrashReports({ driver, entries, appVersion: '1', insert: failing })).resolves.toBe(0);
    const ok = async () => ({ error: null });
    await expect(flushCrashReports({ driver, entries, appVersion: '1', insert: ok })).resolves.toBe(1);
  });

  it('never throws when the network call rejects', async () => {
    const driver = memoryDriver();
    const rejecting = () => Promise.reject(new Error('boom'));
    await expect(
      flushCrashReports({ driver, entries: [entry('2026-12-01T10:00:00.000Z')], appVersion: '1', insert: rejecting }),
    ).resolves.toBe(0);
  });
});
