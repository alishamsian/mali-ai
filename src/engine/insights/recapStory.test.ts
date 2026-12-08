jest.mock('jalaliday', () => jest.requireActual('../../../node_modules/jalaliday/src/dayjs/plugin.ts'));

import { buildRecapStory, recapWindow } from './recapStory';
import type { RecapInput } from './recapStory';
import type { Challenge } from '../../types/challenges';
import type { MoneyGoal, Transaction } from '../../types/finance';

// Tuesday 8 Dec 2026, evening. The Iranian week began on Saturday the 5th.
const now = new Date(2026, 11, 8, 18, 0);
const at = (month: number, d: number) => new Date(2026, month, d, 12, 0).toISOString();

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
    transactionDate: at(11, 6),
    source: 'manual',
    fingerprint: 'f',
    confidence: 1,
    isConfirmed: true,
    needsReview: false,
    createdAt: at(11, 6),
    updatedAt: at(11, 6),
    ...over,
  }) as Transaction;

const input = (over: Partial<RecapInput>): RecapInput => ({
  transactions: [],
  accounts: [],
  goals: [],
  challenges: [],
  settings: { calendar: 'gregorian', financialMonthStartDay: 1 },
  ...over,
});

it('builds a Saturday week with future days dimmed', () => {
  const win = recapWindow('week', {}, now);
  expect(win.start.getDate()).toBe(5);
  const story = buildRecapStory(input({}), 'week', now);
  expect(story.bars).toHaveLength(7);
  expect(story.bars.slice(4).every(b => b.tone === 'future')).toBe(true);
  expect(story.elapsedDays).toBe(4);
  expect(story.hasData).toBe(false);
});

it('compares spend with the same stretch of the last week', () => {
  const story = buildRecapStory(
    input({
      transactions: [
        tx({ amountRial: 1_000_000, transactionDate: at(10, 28) }),
        // Last Wednesday is past the comparable stretch and must not count.
        tx({ amountRial: 9_000_000, transactionDate: at(11, 2) }),
        tx({ amountRial: 400_000, transactionDate: at(11, 6) }),
      ],
    }),
    'week',
    now,
  );
  expect(story.previousExpenseRial).toBe(1_000_000);
  expect(story.spendChangePct).toBe(-60);
  expect(story.hero).toEqual({ kind: 'categoryDown', categoryId: 'food', pct: 60, savedRial: 600_000 });
  expect(story.scoreDelta).not.toBeNull();
});

it('flags a category that grew and suggests a matching challenge', () => {
  const story = buildRecapStory(
    input({
      transactions: [
        tx({ categoryId: 'shopping', amountRial: 200_000, transactionDate: at(10, 29) }),
        tx({ categoryId: 'shopping', amountRial: 900_000, transactionDate: at(11, 7) }),
      ],
    }),
    'week',
    now,
  );
  expect(story.warning).toMatchObject({ kind: 'categoryUp', categoryId: 'shopping', pct: 350 });
  expect(story.next).toBe('noSpend30');
});

it('skips a challenge that is already running', () => {
  const active: Challenge = {
    id: 'c',
    templateId: 'week52',
    startedAt: at(11, 1),
    status: 'active',
    marks: {},
    createdAt: at(11, 1),
    updatedAt: at(11, 1),
  };
  const story = buildRecapStory(input({ challenges: [active] }), 'month', now);
  expect(story.next).toBe('weekendNoSpend');
});

it('sums goal deposits made inside the period', () => {
  const goal = {
    id: 'g',
    userId: 'u',
    title: 'سفر',
    kind: 'savings',
    targetRial: 10_000_000,
    savedRial: 4_000_000,
    createdAt: at(10, 1),
    updatedAt: at(10, 1),
    deposits: [
      { at: at(10, 20), rial: 2_000_000 },
      { at: at(11, 3), rial: 2_000_000 },
    ],
  } as MoneyGoal;
  const story = buildRecapStory(input({ goals: [goal] }), 'month', now);
  expect(story.goalsSavedRial).toBe(2_000_000);
  expect(story.goals[0]).toMatchObject({ share: 0.4, addedShare: 0.2 });
  expect(story.wins.some(w => w.id === 'goal')).toBe(true);
});

it('splits a Jalali year into four seasons from Nowruz', () => {
  const win = recapWindow('year', { calendar: 'jalali' }, now);
  expect(win.labels).toEqual(['بهار', 'تابستان', 'پاییز', 'زمستان']);
  expect(win.start.getMonth()).toBe(2);
  expect(win.start.getDate()).toBe(21);
  expect(win.edges).toHaveLength(5);
});

it('does not praise a bill that simply has not come due yet', () => {
  const story = buildRecapStory(
    input({ transactions: [tx({ categoryId: 'housing', amountRial: 50_000_000, transactionDate: at(10, 28) })] }),
    'week',
    now,
  );
  expect(story.hero?.kind).not.toBe('categoryDown');
});
