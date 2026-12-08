import { sha256 } from 'js-sha256';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { FinanceSnapshot } from '../../database/schema/snapshot';
import { clearGuestPreview } from '../../database/seed/guestPreview';
import type { UserSettings } from '../../types/finance';
import { backupSectionsValid } from '../security/backupSections';

/**
 * Everything besides accounts and transactions syncs as one document per section
 * (public.user_documents). A section is sent only when its content hash changed.
 */
export const CLOUD_SECTIONS = [
  'profile',
  'settings',
  'budgets',
  'budgetCategories',
  'goals',
  'recurring',
  'rules',
  'transfers',
  'netWorthHistory',
  'installmentPlans',
  'cheques',
  'debts',
  'challenges',
] as const;

export type CloudSection = (typeof CLOUD_SECTIONS)[number];

/** Sections newer than supabase/migrations/0006 — see 0007_user_documents_challenges.sql. */
const LATE_SECTIONS = new Set<CloudSection>(['challenges']);
export type CloudSections = Partial<Record<CloudSection, unknown>>;
export type SectionHashes = Partial<Record<CloudSection, string>>;

/**
 * Settings that belong to this phone: credentials, SMS inbox cursors, sync bookkeeping and
 * one-time UI flags. They never leave the device and a restore never overwrites them.
 */
const DEVICE_SETTINGS: (keyof UserSettings)[] = [
  'pinHash',
  'appLockEnabled',
  'biometricUnlock',
  'crashReportsEnabled',
  'lastBackupFileAt',
  'lastManualBackupAt',
  'lastCloudFlushAt',
  'cloudUserId',
  'cloudSectionHashes',
  'smsLastInboxAt',
  'lastHistoricalImportAt',
  'lastImportedSmsId',
  'lastImportedTimestamp',
  'lastSuccessfulSmsSyncAt',
  'lastSuccessfulSmsSyncSmsDate',
  'lastSuccessfulSmsSyncSmsId',
  'lastSmsScanFailure',
  'guestPreviewActive',
  'guestPreviewDismissed',
];

export function withoutDeviceSettings(settings: UserSettings): Partial<UserSettings> {
  const copy: Partial<UserSettings> = { ...settings };
  for (const key of DEVICE_SETTINGS) {
    delete copy[key];
  }
  return copy;
}

export function cloudSectionPayloads(snapshot: FinanceSnapshot): Record<CloudSection, unknown> {
  const s = clearGuestPreview(snapshot);
  return {
    profile: s.profile,
    settings: withoutDeviceSettings(s.settings),
    budgets: s.budgets ?? [],
    budgetCategories: s.budgetCategories ?? [],
    goals: s.goals ?? [],
    recurring: s.recurring ?? [],
    rules: s.rules ?? [],
    transfers: s.transfers ?? [],
    netWorthHistory: s.netWorthHistory ?? [],
    installmentPlans: s.installmentPlans ?? [],
    cheques: s.cheques ?? [],
    debts: s.debts ?? [],
    challenges: s.challenges ?? [],
  };
}

export function sectionHash(payload: unknown): string {
  return sha256(JSON.stringify(payload ?? null));
}

export type PushSectionsResult = { hashes: SectionHashes; error?: string };

/** Upserts the sections whose content changed since `known`; returns the hashes now in the cloud. */
export async function pushSections(
  client: SupabaseClient,
  userId: string,
  snapshot: FinanceSnapshot,
  known: SectionHashes,
): Promise<PushSectionsResult> {
  const payloads = cloudSectionPayloads(snapshot);
  const changed = CLOUD_SECTIONS.filter(section => known[section] !== sectionHash(payloads[section]));
  if (changed.length === 0) {
    return { hashes: known };
  }
  const now = new Date().toISOString();
  const row = (section: CloudSection) => ({ user_id: userId, section, payload: payloads[section], updated_at: now });
  const core = changed.filter(section => !LATE_SECTIONS.has(section));
  const late = changed.filter(section => LATE_SECTIONS.has(section));
  const hashes: SectionHashes = { ...known };
  if (core.length) {
    try {
      const { error } = await client.from('user_documents').upsert(core.map(row));
      if (error) {
        return { hashes: known, error: error.message };
      }
    } catch (err) {
      return { hashes: known, error: err instanceof Error ? err.message : 'sections-failed' };
    }
    for (const section of core) {
      hashes[section] = sectionHash(payloads[section]);
    }
  }
  // Sections added after the first cloud release go one by one: until the server's section
  // list is migrated they are refused, and that must not hold the others back. Left unhashed,
  // they are simply retried on the next flush.
  for (const section of late) {
    try {
      const { error } = await client.from('user_documents').upsert([row(section)]);
      if (!error) {
        hashes[section] = sectionHash(payloads[section]);
      }
    } catch {
      // retried next time
    }
  }
  return { hashes };
}

export async function pullSections(client: SupabaseClient, userId: string): Promise<CloudSections> {
  const { data, error } = await client
    .from('user_documents')
    .select('section, payload')
    .eq('user_id', userId);
  if (error) {
    throw new Error(error.message);
  }
  const sections: CloudSections = {};
  for (const row of (data ?? []) as { section: string; payload: unknown }[]) {
    if ((CLOUD_SECTIONS as readonly string[]).includes(row.section)) {
      sections[row.section as CloudSection] = row.payload;
    }
  }
  // Same checks as an encrypted backup restore: a malformed section is dropped, not trusted.
  return backupSectionsValid(sections) ? sections : validSectionsOnly(sections);
}

function validSectionsOnly(sections: CloudSections): CloudSections {
  const kept: CloudSections = {};
  for (const section of CLOUD_SECTIONS) {
    if (section in sections && backupSectionsValid({ [section]: sections[section] })) {
      kept[section] = sections[section];
    }
  }
  return kept;
}

type WithId = { id: string };

function mergeById<T extends WithId>(local: T[] | undefined, cloud: unknown): T[] {
  const mine = local ?? [];
  if (!Array.isArray(cloud)) {
    return mine;
  }
  const ids = new Set(mine.map(item => item.id));
  return [...mine, ...(cloud as T[]).filter(item => item && typeof item.id === 'string' && !ids.has(item.id))];
}

function mergeByDate<T extends { date: string }>(local: T[] | undefined, cloud: unknown): T[] {
  const mine = local ?? [];
  if (!Array.isArray(cloud)) {
    return mine;
  }
  const dates = new Set(mine.map(item => item.date));
  return [...mine, ...(cloud as T[]).filter(item => item && typeof item.date === 'string' && !dates.has(item.date))]
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Adds cloud records missing on this device; never overwrites a local record. Profile and
 * settings come from the cloud only onto a fresh device, and device-bound settings stay local.
 */
export function mergeCloudSections(
  local: FinanceSnapshot,
  cloud: CloudSections,
  options: { freshDevice: boolean },
): FinanceSnapshot {
  const next: FinanceSnapshot = {
    ...local,
    budgets: mergeById(local.budgets, cloud.budgets),
    budgetCategories: mergeById(local.budgetCategories, cloud.budgetCategories),
    goals: mergeById(local.goals, cloud.goals),
    recurring: mergeById(local.recurring, cloud.recurring),
    rules: mergeById(local.rules, cloud.rules),
    transfers: mergeById(local.transfers, cloud.transfers),
    installmentPlans: mergeById(local.installmentPlans, cloud.installmentPlans),
    cheques: mergeById(local.cheques, cloud.cheques),
    debts: mergeById(local.debts, cloud.debts),
    challenges: mergeById(local.challenges ?? [], cloud.challenges),
    netWorthHistory: mergeByDate(local.netWorthHistory, cloud.netWorthHistory),
  };
  if (options.freshDevice) {
    if (cloud.profile && typeof cloud.profile === 'object') {
      next.profile = { ...local.profile, ...(cloud.profile as object), id: local.profile.id };
    }
    if (cloud.settings && typeof cloud.settings === 'object') {
      const deviceOnly: Partial<UserSettings> = {};
      for (const key of DEVICE_SETTINGS) {
        (deviceOnly as Record<string, unknown>)[key] = local.settings[key];
      }
      next.settings = {
        ...local.settings,
        ...withoutDeviceSettings(cloud.settings as UserSettings),
        ...deviceOnly,
        userId: local.settings.userId,
      };
    }
  }
  return next;
}
