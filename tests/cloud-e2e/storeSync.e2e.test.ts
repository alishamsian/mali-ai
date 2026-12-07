/**
 * Two-phone cloud sync through the real store against a real Supabase project.
 * Skipped unless CLOUD_E2E_CONFIG is set (see cloudSync.e2e.test.ts).
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { buildShowcase } from '../../src/database/seed/devShowcase';
import { emptySnapshot, type FinanceSnapshot } from '../../src/database/schema/snapshot';
import { getSupabase } from '../../src/services/supabase/client';
import { useFinanceStore } from '../../src/store/finance/store';
import type { MoneyGoal } from '../../src/types/finance';
import type { PersonalDebt } from '../../src/types/obligations';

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

jest.setTimeout(180_000);

const state = () => useFinanceStore.getState();
const stamp = '2026-11-01T08:00:00.000Z';

const goal: MoneyGoal = {
  id: 'goal_e2e_trip',
  userId: 'local-user',
  title: 'سفر',
  kind: 'travel',
  targetRial: 500_000_000,
  savedRial: 120_000_000,
  createdAt: stamp,
  updatedAt: stamp,
};

const debt: PersonalDebt = {
  id: 'debt_e2e_1',
  person: 'دوست',
  direction: 'lent',
  amountRial: 30_000_000,
  date: stamp,
  settlements: [],
  createdAt: stamp,
  updatedAt: stamp,
};

/** A phone's local data: replace the store snapshot and save it. */
function loadPhone(snapshot: FinanceSnapshot) {
  useFinanceStore.setState({ snapshot });
  state().persist();
}

maybe('two phones syncing through the store', () => {
  let client: SupabaseClient;
  let userId: string;

  const count = async (table: string) => {
    const { count: n, error } = await client
      .from(table)
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId);
    if (error) {
      throw new Error(error.message);
    }
    return n ?? 0;
  };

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
    for (const table of ['transactions', 'financial_accounts', 'user_documents']) {
      await client.from(table).delete().eq('user_id', userId);
    }
    await state().hydrate();
  });

  afterAll(async () => {
    await client?.auth.signOut();
  });

  it('phone A uploads everything on its first flush, without a sign-in hook', async () => {
    const phoneA = buildShowcase(emptySnapshot('local-user'));
    phoneA.goals = [goal];
    phoneA.debts = [debt];
    phoneA.settings = { ...phoneA.settings, theme: 'light', appLockEnabled: true };
    loadPhone(phoneA);

    await state().flushCloud();

    const after = state().snapshot;
    expect(state().cloudStatus).toEqual({ lastError: null, signedIn: true });
    expect(after.settings.cloudUserId).toBe(userId);
    expect(after.syncQueue).toHaveLength(0);
    expect(after.settings.lastCloudFlushAt).toBeTruthy();
    expect(await count('financial_accounts')).toBe(phoneA.accounts.length);
    expect(await count('transactions')).toBe(phoneA.transactions.length);
    expect(await count('user_documents')).toBe(12);

    // Device-bound settings never leave the phone.
    const { data } = await client
      .from('user_documents')
      .select('payload')
      .eq('user_id', userId)
      .eq('section', 'settings')
      .single();
    const cloudSettings = (data as { payload: Record<string, unknown> }).payload;
    expect(cloudSettings.theme).toBe('light');
    expect(cloudSettings).not.toHaveProperty('appLockEnabled');
    expect(cloudSettings).not.toHaveProperty('cloudUserId');
  });

  it('a second flush with no changes sends nothing new', async () => {
    const before = state().snapshot.settings.cloudSectionHashes;
    await state().flushCloud();
    expect(state().snapshot.settings.cloudSectionHashes).toEqual(before);
    expect(state().cloudStatus.lastError).toBeNull();
  });

  it('phone B (empty) signs in and gets everything back', async () => {
    const phoneA = state().snapshot;
    loadPhone(emptySnapshot('local-user'));

    await state().completeCloudSignIn();

    const phoneB = state().snapshot;
    expect(phoneB.accounts.map(a => a.id).sort()).toEqual(phoneA.accounts.map(a => a.id).sort());
    expect(phoneB.transactions).toHaveLength(phoneA.transactions.length);
    expect(phoneB.goals.map(g => g.id)).toEqual([goal.id]);
    expect(phoneB.debts.map(d => d.id)).toEqual([debt.id]);
    expect(phoneB.budgets.map(b => b.id).sort()).toEqual(phoneA.budgets.map(b => b.id).sort());
    expect(phoneB.settings.theme).toBe('light');
    // The lock belongs to phone A; phone B keeps its own (off).
    expect(phoneB.settings.appLockEnabled).toBe(false);
    expect(phoneB.settings.cloudUserId).toBe(userId);
    expect(state().cloudStatus.lastError).toBeNull();
  });

  it('edits and deletes on phone B reach the cloud', async () => {
    const victim = state().snapshot.transactions[0];
    state().deleteTransaction(victim.id);
    state().upsertGoal({ ...goal, savedRial: 200_000_000 });
    const txBefore = await count('transactions');

    await state().flushCloud();

    expect(state().snapshot.syncQueue).toHaveLength(0);
    expect(await count('transactions')).toBe(txBefore - 1);
    const { data } = await client
      .from('user_documents')
      .select('payload')
      .eq('user_id', userId)
      .eq('section', 'goals')
      .single();
    const goals = (data as { payload: MoneyGoal[] }).payload;
    expect(goals.find(g => g.id === goal.id)?.savedRial).toBe(200_000_000);
  });

  it('signing out and in with an empty session shows signed out', async () => {
    state().forgetCloudAccount();
    expect(state().snapshot.settings.cloudUserId).toBeUndefined();
    (getSupabase as jest.Mock).mockReturnValue({
      auth: { getSession: async () => ({ data: { session: null } }) },
    });
    await state().flushCloud();
    expect(state().cloudStatus).toEqual({ lastError: null, signedIn: false });
    (getSupabase as jest.Mock).mockReturnValue(client);
  });
});
