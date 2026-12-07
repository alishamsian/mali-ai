/**
 * Real end-to-end cloud sync against a Supabase project, with the app's own sync code.
 * Skipped unless CLOUD_E2E_CONFIG points at a JSON file:
 *   { "url", "anon", "email", "password" }  (a confirmed test user; never a real account)
 * Run: CLOUD_E2E_CONFIG=/path/e2e.json npx jest tests/cloud-e2e --runInBand
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { buildShowcase } from '../../src/database/seed/devShowcase';
import { emptySnapshot } from '../../src/database/schema/snapshot';
import { getSupabase } from '../../src/services/supabase/client';
import { flushSyncQueue } from '../../src/services/sync/flush';
import { pullCloudRecords } from '../../src/services/sync/pull';
import { createQueueItem, enqueueSync } from '../../src/services/sync/queue';
import type { SyncQueueItem } from '../../src/types/finance';

jest.mock('../../src/services/supabase/client', () => ({
  getSupabase: jest.fn(),
  isSupabaseConfigured: () => true,
}));

declare const process: { env: Record<string, string | undefined> };
declare const require: (name: 'fs') => { readFileSync(path: string, encoding: 'utf8'): string };

type Config = { url: string; anon: string; email: string; password: string };
const configPath = process.env.CLOUD_E2E_CONFIG;
const config: Config | null = configPath
  ? JSON.parse(require('fs').readFileSync(configPath, 'utf8'))
  : null;
const maybe = config ? describe : describe.skip;

jest.setTimeout(120_000);

maybe('cloud sync against a real Supabase project', () => {
  let client: SupabaseClient;
  let userId: string;

  beforeAll(async () => {
    const memory = new Map<string, string>();
    client = createClient(config!.url, config!.anon, {
      auth: {
        persistSession: true,
        autoRefreshToken: false,
        storage: {
          getItem: (k: string) => memory.get(k) ?? null,
          setItem: (k: string, v: string) => void memory.set(k, v),
          removeItem: (k: string) => void memory.delete(k),
        },
      },
    });
    const { data, error } = await client.auth.signInWithPassword({
      email: config!.email,
      password: config!.password,
    });
    if (error || !data.user) {
      throw new Error(`sign-in failed: ${error?.message}`);
    }
    userId = data.user.id;
    (getSupabase as jest.Mock).mockReturnValue(client);
    await client.from('transactions').delete().eq('user_id', userId);
    await client.from('financial_accounts').delete().eq('user_id', userId);
  });

  afterAll(async () => {
    await client?.auth.signOut();
  });

  it('uploads a realistic snapshot, then restores it intact', async () => {
    const snapshot = buildShowcase(emptySnapshot('local-user'));
    expect(snapshot.accounts.length).toBeGreaterThan(0);
    expect(snapshot.transactions.length).toBeGreaterThan(0);

    let queue: SyncQueueItem[] = [];
    for (const a of snapshot.accounts) {
      queue = enqueueSync(queue, createQueueItem('financial_accounts', a.id, 'upsert', a));
    }
    for (const tx of snapshot.transactions) {
      queue = enqueueSync(queue, createQueueItem('transactions', tx.id, 'upsert', tx));
    }

    const { queue: left, ran } = await flushSyncQueue(queue, { accounts: snapshot.accounts });
    expect(ran).toBe(true);
    const errors = [...new Set(left.map(i => i.lastError))];
    expect({ left: left.length, errors }).toEqual({ left: 0, errors: [] });

    const pulled = await pullCloudRecords();
    if (!pulled.ok) {
      throw new Error(pulled.error);
    }
    expect(pulled.records.skipped).toBe(0);
    expect(pulled.records.accounts.map(a => a.id).sort()).toEqual(snapshot.accounts.map(a => a.id).sort());
    expect(pulled.records.transactions.length).toBe(snapshot.transactions.length);
  });
});
