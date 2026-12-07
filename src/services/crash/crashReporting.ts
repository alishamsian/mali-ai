import { APP_VERSION } from '../../app/config/version';
import { getSupabase } from '../supabase/client';
import { getCrashLog, getCrashLogStorage, onCrashRecorded } from './crashLog';
import { flushCrashReports } from './crashUpload';

function flushNow(): Promise<number> {
  const driver = getCrashLogStorage();
  const supabase = getSupabase();
  if (!driver || !supabase) {
    return Promise.resolve(0);
  }
  return flushCrashReports({
    driver,
    entries: getCrashLog(),
    appVersion: APP_VERSION,
    insert: rows => supabase.from('crash_reports').insert(rows),
  });
}

/** Follows the user's crash-report setting: upload what is pending and every new crash. */
export function applyCrashReporting(enabled: boolean): void {
  if (!enabled) {
    onCrashRecorded(null);
    return;
  }
  onCrashRecorded(() => void flushNow());
  void flushNow();
}
