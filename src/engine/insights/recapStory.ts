import type { CategoryId, FinancialAccount, MoneyGoal, Transaction } from '../../types/finance';
import type { Challenge, ChallengeTemplateId } from '../../types/challenges';
import type { FinancialMonthSettings } from './monthPeriod';
import { currentMonthWindow, localDaysBetween } from './monthPeriod';
import { categoryTotals, expenseDeltaRial, isTransferLike, monthlyTotals } from './analytics';
import { computeHealthScore, vaultGrade } from './pro';
import { liquidBalanceRial } from '../obligations/dues';
import { challengeTemplate, loggingStreak } from '../challenges/challenges';
import { isoForJalaliDayKey, jalaliKey, toJalaliYmd } from '../../utils/dates/jalali';

export type RecapPeriod = 'week' | 'month' | 'year';

export type RecapBar = {
  label: string;
  spendRial: number;
  limitRial: number | null;
  tone: 'under' | 'near' | 'over' | 'future';
};

export type RecapHero =
  | { kind: 'categoryDown'; categoryId: CategoryId; pct: number; savedRial: number }
  | { kind: 'noSpendDays'; days: number }
  | { kind: 'savedShare'; pct: number };

export type RecapWarning =
  | { kind: 'categoryUp'; categoryId: CategoryId; pct: number; extraRial: number }
  | { kind: 'weekend'; share: number }
  | { kind: 'concentration'; categoryId: CategoryId; share: number }
  | { kind: 'overspent'; rial: number };

export type RecapWin = { id: string; title: string; sub: string };

export type RecapGoal = { id: string; title: string; share: number; addedShare: number; addedRial: number };

export type RecapStory = {
  period: RecapPeriod;
  start: Date;
  end: Date;
  /** How many whole days of the period have passed, today included. */
  elapsedDays: number;
  totalDays: number;
  hasData: boolean;
  score: number;
  grade: ReturnType<typeof vaultGrade>;
  /** Score change against the same stretch of the previous period, or null with no history. */
  scoreDelta: number | null;
  incomeRial: number;
  expenseRial: number;
  savingsRate: number;
  previousExpenseRial: number;
  /** Spend change against the same stretch of the previous period, or null with no history. */
  spendChangePct: number | null;
  bars: RecapBar[];
  /** Where the bars' dashed limit comes from. */
  limitSource: 'budget' | 'average' | null;
  hero: RecapHero | null;
  warning: RecapWarning | null;
  wins: RecapWin[];
  goalsSavedRial: number;
  goals: RecapGoal[];
  next: ChallengeTemplateId | null;
};

export type RecapInput = {
  transactions: Transaction[];
  accounts: FinancialAccount[];
  goals: MoneyGoal[];
  challenges: Challenge[];
  settings: FinancialMonthSettings;
  monthlyBudgetRial?: number;
};

const WEEK_LABELS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
const SEASONS = ['بهار', 'تابستان', 'پاییز', 'زمستان'];
const IGNORED: CategoryId[] = ['income', 'transfer', 'fee'];

function midnight(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

function jalaliDate(year: number, month: number): Date {
  return midnight(new Date(isoForJalaliDayKey(jalaliKey(year, month, 1))));
}

type Window = { start: Date; end: Date; previousStart: Date; edges: Date[]; labels: string[] };

/** The period that contains `now`, its predecessor and the bucket edges its bars use. */
export function recapWindow(period: RecapPeriod, settings: FinancialMonthSettings, now: Date): Window {
  if (period === 'week') {
    // Iranian weeks start on Saturday.
    const start = addDays(midnight(now), -((now.getDay() + 1) % 7));
    const edges = Array.from({ length: 8 }, (_, i) => addDays(start, i));
    return { start, end: edges[7], previousStart: addDays(start, -7), edges, labels: WEEK_LABELS };
  }
  if (period === 'month') {
    const win = currentMonthWindow(settings, now);
    const edges: Date[] = [];
    for (let d = win.start; d < win.end; d = addDays(d, 7)) {
      edges.push(d);
    }
    // Fold a stub of fewer than four days into the last week.
    if (edges.length > 1 && localDaysBetween(edges[edges.length - 1], win.end) < 4) {
      edges.pop();
    }
    edges.push(win.end);
    const labels = edges.slice(0, -1).map((_, i) => `هفتهٔ ${i + 1}`);
    return { start: win.start, end: win.end, previousStart: win.previousStart, edges, labels };
  }
  if (settings.calendar === 'gregorian') {
    const y = now.getFullYear();
    const edges = [0, 3, 6, 9, 12].map(m => new Date(y, m, 1));
    return { start: edges[0], end: edges[4], previousStart: new Date(y - 1, 0, 1), edges, labels: ['فصل ۱', 'فصل ۲', 'فصل ۳', 'فصل ۴'] };
  }
  let { year } = toJalaliYmd(now.toISOString());
  if (jalaliDate(year, 1) > now) {
    year -= 1;
  }
  const edges = [1, 4, 7, 10].map(m => jalaliDate(year, m)).concat(jalaliDate(year + 1, 1));
  return { start: edges[0], end: edges[4], previousStart: jalaliDate(year - 1, 1), edges, labels: SEASONS };
}

function within(transactions: Transaction[], start: Date, end: Date): Transaction[] {
  const a = start.getTime();
  const b = end.getTime();
  return transactions.filter(tx => {
    const t = new Date(tx.transactionDate).getTime();
    return t >= a && t < b;
  });
}

function spend(transactions: Transaction[]): number {
  return Math.max(0, transactions.reduce((s, tx) => s + expenseDeltaRial(tx), 0));
}

function spendCategories(transactions: Transaction[]): [CategoryId, number][] {
  return (Object.entries(categoryTotals(transactions)) as [CategoryId, number][])
    .filter(([id, rial]) => rial > 0 && !IGNORED.includes(id))
    .sort((a, b) => b[1] - a[1]);
}

function scoreFor(transactions: Transaction[], previous: Transaction[], days: number, liquidRial: number): number {
  const { incomeRial, expenseRial } = monthlyTotals(transactions);
  const savingsRate = incomeRial > 0 ? (incomeRial - expenseRial) / incomeRial : expenseRial > 0 ? -0.2 : 0;
  const perDay = expenseRial / Math.max(1, days);
  const before = monthlyTotals(previous).expenseRial;
  const cats = spendCategories(transactions);
  return computeHealthScore({
    savingsRate,
    runwayDays: perDay > 0 ? Math.round(liquidRial / perDay) : null,
    paceRatio: before > 0 ? expenseRial / before : 0,
    anomalyCount: 0,
    topShare: expenseRial > 0 && cats[0] ? cats[0][1] / expenseRial : 0,
  });
}

function bestHero(now: [CategoryId, number][], before: [CategoryId, number][], noSpendDays: number, savingsRate: number): RecapHero | null {
  const was = new Map(before);
  let best: RecapHero | null = null;
  for (const [id, prevRial] of was) {
    const rial = now.find(([c]) => c === id)?.[1] ?? 0;
    const saved = prevRial - rial;
    // A bill that simply hasn't come due yet (rent, a yearly fee) isn't a win.
    if (rial > 0 && saved > 0 && saved / prevRial >= 0.1 && (!best || (best.kind === 'categoryDown' && saved > best.savedRial))) {
      best = { kind: 'categoryDown', categoryId: id, pct: Math.round((saved / prevRial) * 100), savedRial: saved };
    }
  }
  if (best) {
    return best;
  }
  if (savingsRate >= 0.1) {
    return { kind: 'savedShare', pct: Math.round(savingsRate * 100) };
  }
  return noSpendDays > 0 ? { kind: 'noSpendDays', days: noSpendDays } : null;
}

function warningFor(
  tx: Transaction[],
  now: [CategoryId, number][],
  before: [CategoryId, number][],
  incomeRial: number,
  expenseRial: number,
): RecapWarning | null {
  const was = new Map(before);
  let worst: RecapWarning | null = null;
  for (const [id, rial] of now) {
    const prevRial = was.get(id) ?? 0;
    const extra = rial - prevRial;
    if (prevRial > 0 && extra / prevRial >= 0.2 && extra >= expenseRial * 0.05 && (!worst || (worst.kind === 'categoryUp' && extra > worst.extraRial))) {
      worst = { kind: 'categoryUp', categoryId: id, pct: Math.round((extra / prevRial) * 100), extraRial: extra };
    }
  }
  if (worst) {
    return worst;
  }
  if (incomeRial > 0 && expenseRial > incomeRial) {
    return { kind: 'overspent', rial: expenseRial - incomeRial };
  }
  // Thursday and Friday together are 2/7 of the week; flag when they take far more.
  const weekend = spend(tx.filter(t => [4, 5].includes(new Date(t.transactionDate).getDay())));
  if (expenseRial > 0 && weekend / expenseRial >= 0.45) {
    return { kind: 'weekend', share: weekend / expenseRial };
  }
  const top = now[0];
  if (top && top[0] !== 'other' && expenseRial > 0 && top[1] / expenseRial >= 0.5) {
    return { kind: 'concentration', categoryId: top[0], share: top[1] / expenseRial };
  }
  return null;
}

function nextChallenge(warning: RecapWarning | null, challenges: Challenge[]): ChallengeTemplateId | null {
  const active = new Set(challenges.filter(c => c.status === 'active').map(c => c.templateId));
  const wanted: ChallengeTemplateId[] = [];
  if (warning?.kind === 'weekend') {
    wanted.push('weekendNoSpend');
  }
  if (warning?.kind === 'categoryUp' || warning?.kind === 'concentration') {
    const id = warning.categoryId;
    if (id === 'subscriptions') {
      wanted.push('subsCleanup');
    } else if (id === 'food') {
      wanted.push('homeCoffee');
    } else if (id === 'shopping' || id === 'clothing' || id === 'entertainment') {
      wanted.push('noSpend30', 'cashOnly');
    }
  }
  if (warning?.kind === 'overspent') {
    wanted.push('noSpend30');
  }
  wanted.push('week52', 'weekendNoSpend', 'step50k', 'noSpend30', 'homeCoffee', 'cashOnly', 'subsCleanup');
  return wanted.find(id => !active.has(id)) ?? null;
}

/** Rounded percent change that never claims «100٪ less» while something was still spent. */
function changePct(current: number, previous: number): number {
  const pct = Math.round(((current - previous) / previous) * 100);
  return current > 0 ? Math.max(-99, pct) : pct;
}

export function buildRecapStory(input: RecapInput, period: RecapPeriod, now = new Date()): RecapStory {
  const win = recapWindow(period, input.settings, now);
  const totalDays = Math.max(1, localDaysBetween(win.start, win.end));
  const elapsedDays = Math.min(totalDays, Math.max(1, localDaysBetween(win.start, now) + 1));
  const asOf = new Date(Math.min(now.getTime() + 1, win.end.getTime()));
  // Compare like with like: the same stretch of the previous period.
  const prevEnd = new Date(Math.min(win.start.getTime(), win.previousStart.getTime() + (asOf.getTime() - win.start.getTime())));
  const tx = within(input.transactions, win.start, asOf);
  const prevTx = within(input.transactions, win.previousStart, prevEnd);
  const prevAll = within(input.transactions, win.previousStart, win.start);
  const { incomeRial, expenseRial } = monthlyTotals(tx);
  const previousExpenseRial = monthlyTotals(prevTx).expenseRial;
  const savingsRate = incomeRial > 0 ? (incomeRial - expenseRial) / incomeRial : 0;
  const liquidRial = liquidBalanceRial(input.accounts);
  const hasHistory = prevTx.some(t => !isTransferLike(t));

  const score = scoreFor(tx, prevTx, elapsedDays, liquidRial);
  const prevScore = hasHistory ? scoreFor(prevTx, within(input.transactions, addDays(win.previousStart, -totalDays), win.previousStart), elapsedDays, liquidRial) : null;

  // Budget per day wins; otherwise last period's daily average is the yardstick.
  const prevDays = Math.max(1, localDaysBetween(win.previousStart, win.start));
  const hasBudget = !!input.monthlyBudgetRial && input.monthlyBudgetRial > 0;
  const perDayLimit = hasBudget
    ? (input.monthlyBudgetRial ?? 0) / 30
    : spend(prevAll) > 0 ? spend(prevAll) / prevDays : null;
  const bars: RecapBar[] = win.labels.map((label, i) => {
    const a = win.edges[i];
    const b = win.edges[i + 1];
    const future = a.getTime() > now.getTime();
    const spendRial = future ? 0 : spend(within(tx, a, b));
    const limitRial = perDayLimit == null ? null : Math.round(perDayLimit * Math.max(1, localDaysBetween(a, b)));
    const tone: RecapBar['tone'] = future
      ? 'future'
      : limitRial == null || spendRial <= limitRial
      ? 'under'
      : spendRial > limitRial * 1.5
      ? 'over'
      : 'near';
    return { label, spendRial, limitRial, tone };
  });

  let noSpendDays = 0;
  for (let i = 0; i < elapsedDays; i++) {
    const d = addDays(win.start, i);
    if (d.getTime() <= now.getTime() && spend(within(tx, d, addDays(d, 1))) === 0) {
      noSpendDays++;
    }
  }
  // Don't count today as a no-spend day before it's over.
  if (noSpendDays > 0 && spend(within(tx, midnight(now), addDays(midnight(now), 1))) === 0) {
    noSpendDays--;
  }

  const cats = spendCategories(tx);
  const prevCats = spendCategories(prevTx);
  const warning = warningFor(tx, cats, prevCats, incomeRial, expenseRial);

  const startMs = win.start.getTime();
  const nowMs = asOf.getTime();
  const inPeriod = (iso: string) => {
    const t = new Date(iso).getTime();
    return t >= startMs && t < nowMs;
  };
  const goals: RecapGoal[] = input.goals
    .filter(g => g.targetRial > 0)
    .map(g => {
      const addedRial = (g.deposits ?? []).filter(d => inPeriod(d.at)).reduce((s, d) => s + d.rial, 0);
      return {
        id: g.id,
        title: g.title,
        share: Math.min(1, g.savedRial / g.targetRial),
        addedShare: Math.min(1, addedRial / g.targetRial),
        addedRial,
      };
    })
    .sort((a, b) => b.addedRial - a.addedRial || b.share - a.share)
    .slice(0, 3);
  const goalsSavedRial = input.goals.reduce(
    (s, g) => s + (g.deposits ?? []).filter(d => inPeriod(d.at)).reduce((x, d) => x + d.rial, 0),
    0,
  );

  const wins: RecapWin[] = [];
  if (noSpendDays > 0) {
    wins.push({ id: 'noSpend', title: `${noSpendDays} روز بی‌خرج`, sub: 'روزهایی که هیچ خرجی نداشتی' });
  }
  const streak = loggingStreak(input.transactions, now);
  if (streak >= 3) {
    wins.push({ id: 'logger', title: `${streak} روز ثبت پیاپی`, sub: 'هر روز دخل و خرجت رو نوشتی' });
  }
  if (hasHistory && expenseRial < previousExpenseRial) {
    wins.push({ id: 'lessSpend', title: 'خرج کمتر', sub: 'نسبت به همین بازهٔ دورهٔ قبل' });
  }
  if (incomeRial > 0 && savingsRate >= 0.2) {
    wins.push({ id: 'saver', title: 'پس‌اندازکار', sub: 'دست‌کم یک‌پنجم درآمدت موند' });
  }
  const okMarks = input.challenges.reduce(
    (s, c) => s + Object.entries(c.marks).filter(([k, m]) => m === 'ok' && inPeriod(isoForJalaliDayKey(k))).length,
    0,
  );
  if (okMarks > 0) {
    wins.push({ id: 'challenge', title: `${okMarks} علامت موفق`, sub: 'تو چالش‌هات' });
  }
  if (goalsSavedRial > 0) {
    wins.push({ id: 'goal', title: 'واریز به هدف', sub: 'یه قدم به هدف‌هات نزدیک‌تر شدی' });
  }
  for (const c of input.challenges) {
    if (c.status === 'done' && c.endedAt && inPeriod(c.endedAt)) {
      wins.push({ id: `done-${c.id}`, title: challengeTemplate(c.templateId).title, sub: 'این چالش رو تموم کردی' });
    }
  }

  return {
    period,
    start: win.start,
    end: win.end,
    elapsedDays,
    totalDays,
    hasData: tx.some(t => !isTransferLike(t)),
    score,
    grade: vaultGrade(score),
    scoreDelta: prevScore == null ? null : score - prevScore,
    incomeRial,
    expenseRial,
    savingsRate,
    previousExpenseRial,
    spendChangePct: hasHistory && previousExpenseRial > 0 ? changePct(expenseRial, previousExpenseRial) : null,
    bars,
    limitSource: hasBudget ? 'budget' : perDayLimit == null ? null : 'average',
    hero: bestHero(cats, prevCats, noSpendDays, savingsRate),
    warning,
    wins: wins.slice(0, 4),
    goalsSavedRial,
    goals,
    next: nextChallenge(warning, input.challenges),
  };
}
