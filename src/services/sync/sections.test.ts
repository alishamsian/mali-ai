import { emptySnapshot } from '../../database/schema/snapshot';
import type { MoneyGoal } from '../../types/finance';
import {
  CLOUD_SECTIONS,
  cloudSectionPayloads,
  mergeCloudSections,
  pushSections,
  sectionHash,
} from './sections';

const stamp = '2026-11-01T08:00:00.000Z';
const goal = (id: string, savedRial = 0): MoneyGoal => ({
  id,
  userId: 'local-user',
  title: id,
  kind: 'savings',
  targetRial: 1_000,
  savedRial,
  createdAt: stamp,
  updatedAt: stamp,
});

describe('cloudSectionPayloads', () => {
  it('keeps device-bound settings on the phone', () => {
    const snapshot = emptySnapshot();
    snapshot.settings = {
      ...snapshot.settings,
      theme: 'light',
      appLockEnabled: true,
      pinHash: 'secret',
      cloudUserId: 'u1',
      lastSuccessfulSmsSyncAt: stamp,
    };
    const settings = cloudSectionPayloads(snapshot).settings as Record<string, unknown>;
    expect(settings.theme).toBe('light');
    for (const key of ['appLockEnabled', 'pinHash', 'cloudUserId', 'lastSuccessfulSmsSyncAt']) {
      expect(settings).not.toHaveProperty(key);
    }
  });

  it('covers every section', () => {
    expect(Object.keys(cloudSectionPayloads(emptySnapshot())).sort()).toEqual([...CLOUD_SECTIONS].sort());
  });
});

describe('mergeCloudSections', () => {
  it('adds missing records and never overwrites local ones', () => {
    const local = { ...emptySnapshot(), goals: [goal('g1', 50)] };
    const merged = mergeCloudSections(local, { goals: [goal('g1', 999), goal('g2')] }, { freshDevice: false });
    expect(merged.goals.map(g => [g.id, g.savedRial])).toEqual([
      ['g1', 50],
      ['g2', 0],
    ]);
  });

  it('takes profile and settings only onto a fresh device, keeping its own lock', () => {
    const local = emptySnapshot();
    local.settings = { ...local.settings, appLockEnabled: false, theme: 'dark' };
    const cloud = { settings: { theme: 'light', appLockEnabled: true }, profile: { displayName: 'علی' } };

    const used = mergeCloudSections(local, cloud, { freshDevice: false });
    expect(used.settings.theme).toBe('dark');

    const fresh = mergeCloudSections(local, cloud, { freshDevice: true });
    expect(fresh.settings.theme).toBe('light');
    expect(fresh.settings.appLockEnabled).toBe(false);
    expect(fresh.profile.displayName).toBe('علی');
    expect(fresh.profile.id).toBe(local.profile.id);
  });

  it('merges net-worth history by date', () => {
    const point = (date: string, netWorthRial: number) => ({ date, assetsRial: 0, liabilitiesRial: 0, netWorthRial });
    const local = { ...emptySnapshot(), netWorthHistory: [point('2026-11-02', 2)] };
    const merged = mergeCloudSections(
      local,
      { netWorthHistory: [point('2026-11-01', 1), point('2026-11-02', 99)] },
      { freshDevice: false },
    );
    expect(merged.netWorthHistory).toEqual([point('2026-11-01', 1), point('2026-11-02', 2)]);
  });
});

describe('pushSections', () => {
  const fakeClient = (error: { message: string } | null = null) => {
    const upsert = jest.fn(async (_rows: { section: string }[]) => ({ error }));
    return { client: { from: () => ({ upsert }) } as never, upsert };
  };

  it('sends only sections whose content changed', async () => {
    const snapshot = { ...emptySnapshot(), goals: [goal('g1')] };
    const payloads = cloudSectionPayloads(snapshot);
    const known = Object.fromEntries(CLOUD_SECTIONS.map(s => [s, sectionHash(payloads[s])]));
    known.goals = 'stale';
    const { client, upsert } = fakeClient();

    const result = await pushSections(client, 'u1', snapshot, known);

    expect(upsert.mock.calls[0][0].map(r => r.section)).toEqual(['goals']);
    expect(result.hashes.goals).toBe(sectionHash(payloads.goals));
    expect(result.error).toBeUndefined();
  });

  it('keeps the old hashes when the upload fails, so it retries', async () => {
    const { client } = fakeClient({ message: 'offline' });
    const result = await pushSections(client, 'u1', emptySnapshot(), {});
    expect(result).toEqual({ hashes: {}, error: 'offline' });
  });

  it('sends challenges on their own, so a server without that section does not block the rest', async () => {
    const upsert = jest.fn(async (rows: { section: string }[]) =>
      ({ error: rows.some(r => r.section === 'challenges') ? { message: 'violates check constraint' } : null }),
    );
    const client = { from: () => ({ upsert }) } as never;
    const result = await pushSections(client, 'u1', emptySnapshot(), {});

    expect(upsert).toHaveBeenCalledTimes(2);
    expect(upsert.mock.calls[1][0].map(r => r.section)).toEqual(['challenges']);
    expect(result.error).toBeUndefined();
    expect(result.hashes.goals).toBeDefined();
    expect(result.hashes.challenges).toBeUndefined();
  });
});
