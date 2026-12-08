import { challengeBadges, challengeOutcome, challengeProgress, expiredChallenges, goalDepositMonths, loggingStreak, personalChallengePicks, slotKey, suggestCheckIn } from './challenges';
import type { Challenge } from '../../types/challenges';
import type { FinancialAccount, MoneyGoal, Transaction } from '../../types/finance';

const start = new Date(2026, 11, 1, 9, 0);
const day = (n: number, h = 12) => new Date(2026, 11, n, h, 0);

const challenge = (over: Partial<Challenge> = {}): Challenge => ({
  id: 'c1',
  templateId: 'noSpend30',
  startedAt: start.toISOString(),
  status: 'active',
  marks: {},
  createdAt: start.toISOString(),
  updatedAt: start.toISOString(),
  ...over,
});

const tx = (over: Partial<Transaction>): Transaction =>
  ({
    id: Math.random().toString(36),
    userId: 'u',
    accountId: 'card',
    type: 'purchase',
    direction: 'out',
    categoryId: 'food',
    amountRial: 100_000,
    currency: 'IRR',
    transactionDate: day(8).toISOString(),
    source: 'manual',
    fingerprint: 'f',
    confidence: 1,
    isConfirmed: true,
    needsReview: false,
    createdAt: day(8).toISOString(),
    updatedAt: day(8).toISOString(),
    ...over,
  }) as Transaction;

it('counts ok days, slips, streak and savings', () => {
  const c = challenge();
  const marks: Challenge['marks'] = {};
  for (let i = 0; i < 7; i++) {
    marks[slotKey(c, i)] = i === 3 ? 'slip' : 'ok';
  }
  const p = challengeProgress({ ...c, marks }, day(8));
  expect(p.today).toBe(7);
  expect(p.ok).toBe(6);
  expect(p.slips).toBe(1);
  expect(p.streak).toBe(3);
  expect(p.bestStreak).toBe(3);
  expect(p.savedRial).toBe(6 * 3_100_000);
  expect(p.left).toBe(22);
  expect(p.finished).toBe(false);
  expect(p.slots[7].isToday).toBe(true);
});

it('grows the weekly saving in the 52-week challenge', () => {
  const c = challenge({ templateId: 'week52' });
  const marks = { [slotKey(c, 0)]: 'ok' as const, [slotKey(c, 1)]: 'ok' as const };
  expect(challengeProgress({ ...c, marks }, day(15)).savedRial).toBe(1_000_000 + 2_000_000);
});

it('suggests a slip when a non-essential purchase was logged today', () => {
  const accounts = [] as FinancialAccount[];
  expect(suggestCheckIn(challenge(), [tx({ categoryId: 'food' })], accounts, day(8))?.mark).toBe('ok');
  expect(suggestCheckIn(challenge(), [tx({ categoryId: 'shopping', merchant: 'دیجی‌کالا' })], accounts, day(8))?.mark).toBe('slip');
  expect(suggestCheckIn(challenge({ templateId: 'week52' }), [], accounts, day(8))).toBeNull();
});

it('measures the logging streak and goal-deposit months', () => {
  const txs = [tx({ transactionDate: day(8).toISOString() }), tx({ transactionDate: day(7).toISOString() }), tx({ transactionDate: day(5).toISOString() })];
  expect(loggingStreak(txs, day(8, 20))).toBe(2);
  const goal = { deposits: [{ at: day(8).toISOString(), rial: 1 }] } as unknown as MoneyGoal;
  expect(goalDepositMonths([goal], day(8))).toBe(1);
});

it('earns badges from the record', () => {
  const c = challenge({ status: 'done' });
  const badges = challengeBadges({ challenges: [c], goals: [], loggingDays: 20, now: day(8) });
  expect(badges.find(b => b.id === 'logger')?.earned).toBe(true);
  expect(badges.find(b => b.id === 'thirty')?.earned).toBe(true);
  expect(badges.find(b => b.id === 'golden')?.earned).toBe(false);
});

it('picks challenges from the user\'s own spending, then general starters', () => {
  const now = day(20, 20);
  const money = (rial: number) => `${rial}`;
  const fa = (n: number) => `${n}`;
  const picks = personalChallengePicks(
    [
      tx({ categoryId: 'shopping', amountRial: 3_000_000, transactionDate: day(9).toISOString() }),
      tx({ merchant: 'کافه لمیز', amountRial: 200_000, transactionDate: day(12).toISOString() }),
      tx({ merchant: 'کافه لمیز', amountRial: 200_000, transactionDate: day(14).toISOString() }),
    ],
    now,
    money,
    fa,
  );
  expect(picks).toHaveLength(3);
  expect(picks[0]).toMatchObject({ templateId: 'noSpend30', saveRial: 3_000_000, fromData: true });
  expect(picks[1]).toMatchObject({ templateId: 'homeCoffee', fromData: true });
  expect(picks[2]).toMatchObject({ templateId: 'week52', fromData: false });
  expect(personalChallengePicks([], now, money, fa).every(p => !p.fromData)).toBe(true);
});

it('closes a challenge whose time is up, done only with enough successful days', () => {
  const c = challenge({ templateId: 'subsCleanup' });
  const later = day(20);
  expect(expiredChallenges([c], later)).toHaveLength(1);
  expect(challengeOutcome(c, later)).toBe('quit');
  const marks: Challenge['marks'] = {};
  for (let i = 0; i < 5; i++) {
    marks[slotKey(c, i)] = 'ok';
  }
  expect(challengeOutcome({ ...c, marks }, later)).toBe('done');
  expect(expiredChallenges([c], day(3))).toHaveLength(0);
});
