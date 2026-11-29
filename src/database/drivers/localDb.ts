import { emptySnapshot, SCHEMA_VERSION, type FinanceSnapshot } from '../schema/snapshot';
import { migrateWealthSnapshot } from '../../features/wealth/migration/migrateAccounts';
import { withSettingsDefaults } from '../../features/settings/lib/settingsDefaults';

export interface StorageDriver {
  get(key: string): string | undefined;
  set(key: string, value: string): void;
}

const KEY = 'mali.finance.v1';
const RESTORE_POINT_KEY = 'mali.finance.before-restore.v1';

export class LocalFinanceDb {
  constructor(private readonly driver: StorageDriver) {}

  load(): FinanceSnapshot {
    const raw = this.driver.get(KEY);
    if (!raw) {
      return emptySnapshot();
    }
    try {
      return this.decode(raw);
    } catch {
      // Keep the unreadable bytes: the next save() replaces KEY with an empty snapshot.
      this.driver.set(`${KEY}.corrupt.${Date.now()}`, raw);
      return emptySnapshot();
    }
  }

  hasRestorePoint(): boolean {
    return Boolean(this.driver.get(RESTORE_POINT_KEY));
  }

  readRestorePoint(): FinanceSnapshot | null {
    const raw = this.driver.get(RESTORE_POINT_KEY);
    return raw ? this.decode(raw) : null;
  }

  clearRestorePoint(): void {
    this.driver.set(RESTORE_POINT_KEY, '');
  }

  replaceWithRestorePoint(snapshot: FinanceSnapshot): void {
    const current = this.driver.get(KEY) ?? JSON.stringify(emptySnapshot(snapshot.profile.id));
    const previousRestorePoint = this.driver.get(RESTORE_POINT_KEY) ?? '';
    this.driver.set(RESTORE_POINT_KEY, current);
    try {
      this.save(snapshot);
    } catch (err) {
      // The active snapshot was not replaced. Keep the earlier rollback if possible.
      this.driver.set(RESTORE_POINT_KEY, previousRestorePoint);
      throw err;
    }
  }

  hasSnapshot(): boolean {
    return Boolean(this.driver.get(KEY));
  }

  /**
   * Same bytes as JSON.stringify(snapshot), still one atomic write, but each top-level
   * section is re-serialized only when its reference changed. Store updates are
   * immutable, so a settings toggle or sync-queue write no longer re-stringifies
   * tens of thousands of transactions.
   */
  save(snapshot: FinanceSnapshot): void {
    const parts: string[] = [];
    for (const [key, value] of Object.entries(snapshot)) {
      if (value === undefined) {
        continue;
      }
      let hit = this.sectionCache.get(key);
      if (!hit || hit.ref !== value) {
        hit = { ref: value, json: JSON.stringify(value) };
        this.sectionCache.set(key, hit);
      }
      parts.push(`${JSON.stringify(key)}:${hit.json}`);
    }
    this.driver.set(KEY, `{${parts.join(',')}}`);
  }

  private readonly sectionCache = new Map<string, { ref: unknown; json: string }>();

  private decode(raw: string): FinanceSnapshot {
    const parsed = JSON.parse(raw) as FinanceSnapshot;
    const defaults = emptySnapshot();
    return migrateWealthSnapshot({
      ...defaults,
      ...parsed,
      version: SCHEMA_VERSION,
      goals: parsed.goals ?? [],
      recurring: parsed.recurring ?? [],
      netWorthHistory: parsed.netWorthHistory ?? [],
      installmentPlans: parsed.installmentPlans ?? [],
      cheques: parsed.cheques ?? [],
      debts: parsed.debts ?? [],
      settings: withSettingsDefaults({ ...defaults.settings, ...parsed.settings }),
    });
  }
}
