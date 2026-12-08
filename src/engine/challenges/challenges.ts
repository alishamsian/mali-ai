import type { Challenge, ChallengeMark, ChallengeTemplateId } from '../../types/challenges';
import type { CategoryId, FinancialAccount, MoneyGoal, Transaction } from '../../types/finance';
import { jalaliDayKey } from '../../utils/dates/jalali';
import { isExpenseLike } from '../insights/analytics';

export type ChallengeCategory = 'save' | 'cut' | 'habit';

export type ChallengeTemplate = {
  id: ChallengeTemplateId;
  category: ChallengeCategory;
  title: string;
  description: string;
  /** Length in check-ins (days, or weeks for a weekly challenge). */
  length: number;
  cadence: 'daily' | 'weekly';
  level: 1 | 2 | 3;
  /** Rough saving per successful check-in, in rial (week 52 grows each week instead). */
  savePerCheckInRial: number;
  /** Which way the colour band leans. */
  tone: 'lapis' | 'expense' | 'warn' | 'positive';
};

const DAY = 86_400_000;
const NON_ESSENTIAL: CategoryId[] = ['shopping', 'clothing', 'entertainment'];

export const CHALLENGE_TEMPLATES: ChallengeTemplate[] = [
  {
    id: 'noSpend30',
    category: 'cut',
    title: '۳۰ روز بدون خرید غیرضروری',
    description: 'لباس، گجت، خرید آنلاین تفریحی — فقط ضروری‌ها. هر روز یه علامت.',
    length: 30,
    cadence: 'daily',
    level: 2,
    savePerCheckInRial: 3_100_000,
    tone: 'lapis',
  },
  {
    id: 'week52',
    category: 'save',
    title: 'چالش ۵۲ هفته',
    description: 'هفتهٔ اول ۱۰۰ هزار، هر هفته ۱۰۰ هزار بیشتر. آخر سال: ۱۳۷ میلیون و ۸۰۰ هزار.',
    length: 52,
    cadence: 'weekly',
    level: 3,
    savePerCheckInRial: 1_000_000,
    tone: 'lapis',
  },
  {
    id: 'weekendNoSpend',
    category: 'cut',
    title: 'آخرهفتهٔ بی‌خرج',
    description: 'پنجشنبه و جمعه هیچ خرج غیرضروری؛ برای آخرهفته‌های پرخرج.',
    length: 4,
    cadence: 'weekly',
    level: 2,
    savePerCheckInRial: 10_000_000,
    tone: 'expense',
  },
  {
    id: 'subsCleanup',
    category: 'cut',
    title: 'اشتراک‌تکونی',
    description: 'یه هفته وقت داری اشتراک‌های بلااستفاده رو پیدا و لغو کنی.',
    length: 7,
    cadence: 'daily',
    level: 1,
    savePerCheckInRial: 0,
    tone: 'warn',
  },
  {
    id: 'cashOnly',
    category: 'habit',
    title: 'فقط نقد',
    description: 'دو هفته خرج‌های روزمره فقط با پول نقد؛ خرج کردن رو حس کن.',
    length: 14,
    cadence: 'daily',
    level: 2,
    savePerCheckInRial: 1_800_000,
    tone: 'positive',
  },
  {
    id: 'homeCoffee',
    category: 'habit',
    title: 'قهوه رو خونه بخور',
    description: 'دو هفته کافه نرو؛ هر روز پول یه قهوه کنار می‌ره.',
    length: 14,
    cadence: 'daily',
    level: 1,
    savePerCheckInRial: 900_000,
    tone: 'lapis',
  },
  {
    id: 'step50k',
    category: 'save',
    title: 'پله‌ای ۵۰ هزار',
    description: 'هر روز ۵۰ هزار بیشتر از دیروز کنار بذار؛ ۳۰ روز.',
    length: 30,
    cadence: 'daily',
    level: 3,
    savePerCheckInRial: 500_000,
    tone: 'positive',
  },
];

export function challengeTemplate(id: ChallengeTemplateId): ChallengeTemplate {
  return CHALLENGE_TEMPLATES.find(t => t.id === id) ?? CHALLENGE_TEMPLATES[0];
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Jalali key of the n-th check-in slot (0-based) of a challenge. */
export function slotKey(challenge: Challenge, index: number): string {
  const step = challengeTemplate(challenge.templateId).cadence === 'weekly' ? 7 : 1;
  return jalaliDayKey(new Date(startOfDay(new Date(challenge.startedAt)) + index * step * DAY + DAY / 2));
}

/** 0-based slot that `now` falls in (may run past the end). */
export function currentSlot(challenge: Challenge, now: Date): number {
  const step = challengeTemplate(challenge.templateId).cadence === 'weekly' ? 7 : 1;
  return Math.max(0, Math.floor((startOfDay(now) - startOfDay(new Date(challenge.startedAt))) / (step * DAY)));
}

/** What a check-in slot is worth: week n of «52 weeks» saves n × 100k, the stair adds 50k a day. */
export function slotSaveRial(template: ChallengeTemplate, index: number): number {
  if (template.id === 'week52' || template.id === 'step50k') {
    return template.savePerCheckInRial * (index + 1);
  }
  return template.savePerCheckInRial;
}

export type ChallengeProgress = {
  template: ChallengeTemplate;
  /** 0-based slot for today, clamped to the last one. */
  today: number;
  slots: { key: string; mark?: ChallengeMark; isToday: boolean; future: boolean }[];
  ok: number;
  slips: number;
  /** Successful check-ins in a row, ending at the latest marked slot. */
  streak: number;
  bestStreak: number;
  /** Share of marked slots that went well. */
  successRate: number;
  savedRial: number;
  left: number;
  finished: boolean;
};

export function challengeProgress(challenge: Challenge, now: Date): ChallengeProgress {
  const template = challengeTemplate(challenge.templateId);
  const slot = currentSlot(challenge, now);
  const today = Math.min(slot, template.length - 1);
  let ok = 0;
  let slips = 0;
  let run = 0;
  let best = 0;
  let saved = 0;
  const slots = Array.from({ length: template.length }, (_, i) => {
    const key = slotKey(challenge, i);
    const mark = challenge.marks[key];
    if (mark === 'ok') {
      ok++;
      run++;
      best = Math.max(best, run);
      saved += slotSaveRial(template, i);
    } else if (mark === 'slip') {
      slips++;
      run = 0;
    } else if (i < today) {
      // A day that passed unmarked breaks the chain.
      run = 0;
    }
    return { key, mark, isToday: i === slot, future: i > slot };
  });
  const marked = ok + slips;
  return {
    template,
    today,
    slots,
    ok,
    slips,
    streak: run,
    bestStreak: best,
    successRate: marked ? ok / marked : 0,
    savedRial: saved,
    left: Math.max(0, template.length - 1 - slot),
    finished: slot >= template.length,
  };
}

/** Share of successful check-ins a challenge needs to count as done rather than just ended. */
const DONE_SHARE = 0.6;

/** How a challenge ends: done with enough successful check-ins, otherwise ended early. */
export function challengeOutcome(challenge: Challenge, now: Date): 'done' | 'quit' {
  const p = challengeProgress(challenge, now);
  return p.ok >= Math.ceil(p.template.length * DONE_SHARE) ? 'done' : 'quit';
}

/** Active challenges whose last slot has passed and that should be closed now. */
export function expiredChallenges(challenges: Challenge[], now: Date): Challenge[] {
  return challenges.filter(c => c.status === 'active' && challengeProgress(c, now).finished);
}

export type CheckInHint = { mark: ChallengeMark; reason: string };

/**
 * A suggestion for today from what was recorded, so the user confirms instead of
 * remembering. Only for challenges the ledger can actually judge.
 */
export function suggestCheckIn(
  challenge: Challenge,
  transactions: Transaction[],
  accounts: FinancialAccount[],
  now: Date,
): CheckInHint | null {
  const todayKey = jalaliDayKey(now);
  const todays = transactions.filter(tx => isExpenseLike(tx) && jalaliDayKey(tx.transactionDate) === todayKey);
  switch (challenge.templateId) {
    case 'noSpend30':
    case 'weekendNoSpend': {
      const hit = todays.find(tx => NON_ESSENTIAL.includes(tx.categoryId));
      return hit
        ? { mark: 'slip', reason: `امروز «${hit.merchant ?? 'یه خرید'}» تو دستهٔ غیرضروری ثبت شده.` }
        : { mark: 'ok', reason: 'از صبح خرید غیرضروری ثبت نشده. تأییدش کن تا زنجیره‌ت ادامه پیدا کنه.' };
    }
    case 'cashOnly': {
      const cashIds = new Set(accounts.filter(a => a.kind === 'cash' || a.kind === 'wallet').map(a => a.id));
      const card = todays.find(tx => !cashIds.has(tx.accountId));
      return card
        ? { mark: 'slip', reason: `امروز «${card.merchant ?? 'یه خرج'}» با کارت ثبت شده.` }
        : { mark: 'ok', reason: 'امروز خرج کارتی ثبت نشده.' };
    }
    case 'homeCoffee': {
      const cafe = todays.find(tx => /کافه|قهوه|کافی|cafe|coffee/i.test(`${tx.merchant ?? ''} ${tx.description ?? ''}`));
      return cafe ? { mark: 'slip', reason: `امروز «${cafe.merchant ?? 'کافه'}» ثبت شده.` } : { mark: 'ok', reason: 'امروز خرج کافه ثبت نشده.' };
    }
    default:
      return null;
  }
}

/** Days in a row, ending today or yesterday, on which at least one transaction was recorded. */
export function loggingStreak(transactions: Transaction[], now: Date): number {
  const days = new Set(transactions.map(tx => jalaliDayKey(tx.transactionDate)));
  let cursor = startOfDay(now);
  if (!days.has(jalaliDayKey(new Date(cursor + DAY / 2)))) {
    cursor -= DAY;
  }
  let n = 0;
  while (days.has(jalaliDayKey(new Date(cursor + DAY / 2)))) {
    n++;
    cursor -= DAY;
  }
  return n;
}

/** Jalali months in a row, ending this month or last, with a deposit into any goal. */
export function goalDepositMonths(goals: MoneyGoal[], now: Date): number {
  const months = new Set<string>();
  for (const g of goals) {
    for (const d of g.deposits ?? []) {
      months.add(jalaliDayKey(d.at).slice(0, 7));
    }
  }
  const monthKey = (offset: number) => {
    const [y, m] = jalaliDayKey(now).split('-').map(Number);
    const total = y * 12 + (m - 1) - offset;
    return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
  };
  let offset = months.has(monthKey(0)) ? 0 : 1;
  let n = 0;
  while (months.has(monthKey(offset))) {
    n++;
    offset++;
  }
  return n;
}

export type Badge = { id: string; title: string; earned: boolean; hint: string };

export function challengeBadges(input: {
  challenges: Challenge[];
  goals: MoneyGoal[];
  loggingDays: number;
  now: Date;
}): Badge[] {
  const progress = input.challenges.map(c => ({ c, p: challengeProgress(c, input.now) }));
  const best = Math.max(0, ...progress.map(x => x.p.bestStreak));
  const done = (id: ChallengeTemplateId) => input.challenges.some(c => c.templateId === id && c.status === 'done');
  const savedTotal = input.goals.reduce((s, g) => s + g.savedRial, 0);
  return [
    { id: 'streak5', title: '۵ روز پیاپی', earned: best >= 5, hint: '۵ علامت موفق پشت سر هم' },
    { id: 'golden', title: 'هفتهٔ طلایی', earned: best >= 7, hint: '۷ روز پیاپی موفق' },
    { id: 'logger', title: 'ثبت‌کار دقیق', earned: input.loggingDays >= 14, hint: '۱۴ روز پیاپی ثبت' },
    { id: 'firstGoal', title: 'اولین هدف', earned: input.goals.some(g => g.targetRial > 0 && g.savedRial >= g.targetRial), hint: 'یه هدف رو کامل کن' },
    { id: 'thirty', title: '۳۰ روز', earned: done('noSpend30') || done('step50k'), hint: 'یه چالش ۳۰ روزه رو تموم کن' },
    { id: 'calmWeekend', title: 'جمعهٔ آروم', earned: done('weekendNoSpend'), hint: 'آخرهفتهٔ بی‌خرج رو تموم کن' },
    { id: 'subs', title: 'اشتراک‌تکون', earned: done('subsCleanup'), hint: 'اشتراک‌تکونی رو تموم کن' },
    { id: 'hundred', title: 'صدمیلیونی', earned: savedTotal >= 1_000_000_000, hint: '۱۰۰ میلیون تومان تو هدف‌ها' },
  ];
}

export type ChallengePick = { templateId: ChallengeTemplateId; why: string; saveRial: number | null; fromData: boolean };

const CAFE = /کافه|قهوه|کافی|cafe|coffee/i;

function templateSaving(id: ChallengeTemplateId): number {
  const t = challengeTemplate(id);
  return Array.from({ length: t.length }, (_, i) => slotSaveRial(t, i)).reduce((a, b) => a + b, 0);
}

/**
 * Three challenges picked from the last 30 days of spending, each with the reason in the
 * user's own numbers. Falls back to general starters when the ledger has too little.
 */
export function personalChallengePicks(
  transactions: Transaction[],
  now: Date,
  money: (rial: number) => string,
  fa: (n: number) => string,
): ChallengePick[] {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29).getTime();
  const recent = transactions.filter(tx => isExpenseLike(tx) && new Date(tx.transactionDate).getTime() >= from && new Date(tx.transactionDate).getTime() <= now.getTime());
  const sum = (list: Transaction[]) => list.reduce((s, tx) => s + tx.amountRial, 0);
  const picks: ChallengePick[] = [];

  // Thursday and Friday: 8 or 9 of the last 30 days.
  const isWeekend = (tx: Transaction) => [4, 5].includes(new Date(tx.transactionDate).getDay());
  const weekendDays = Array.from({ length: 30 }, (_, i) => new Date(from + i * DAY + DAY / 2)).filter(d => [4, 5].includes(d.getDay())).length;
  const weekendDaily = sum(recent.filter(isWeekend)) / Math.max(1, weekendDays);
  const otherDaily = sum(recent.filter(tx => !isWeekend(tx))) / Math.max(1, 30 - weekendDays);
  if (otherDaily > 0 && weekendDaily / otherDaily >= 1.3) {
    const ratio = Math.round((weekendDaily / otherDaily) * 10) / 10;
    picks.push({
      templateId: 'weekendNoSpend',
      why: `پنجشنبه و جمعه‌ها خرجت ${fa(ratio)} برابر روزهای دیگه‌ست.`,
      saveRial: Math.round((weekendDaily - otherDaily) * 8),
      fromData: true,
    });
  }
  const extra = sum(recent.filter(tx => NON_ESSENTIAL.includes(tx.categoryId)));
  if (extra > 0) {
    picks.push({ templateId: 'noSpend30', why: `تو ۳۰ روز گذشته ${money(extra)} خرید غیرضروری داشتی.`, saveRial: extra, fromData: true });
  }
  const cafe = recent.filter(tx => CAFE.test(`${tx.merchant ?? ''} ${tx.description ?? ''}`));
  if (cafe.length >= 2) {
    const total = sum(cafe);
    picks.push({ templateId: 'homeCoffee', why: `تو ۳۰ روز گذشته ${fa(cafe.length)} بار کافه رفتی، جمعاً ${money(total)}.`, saveRial: Math.round((total / 30) * 14), fromData: true });
  }
  const subs = sum(recent.filter(tx => tx.categoryId === 'subscriptions'));
  if (subs > 0) {
    picks.push({ templateId: 'subsCleanup', why: `ماه پیش ${money(subs)} پای اشتراک‌ها رفت.`, saveRial: null, fromData: true });
  }
  picks.sort((a, b) => (b.saveRial ?? 0) - (a.saveRial ?? 0));
  for (const id of ['week52', 'noSpend30', 'weekendNoSpend', 'step50k'] as ChallengeTemplateId[]) {
    if (!picks.some(p => p.templateId === id)) {
      picks.push({ templateId: id, why: challengeTemplate(id).description, saveRial: templateSaving(id) || null, fromData: false });
    }
  }
  return picks.slice(0, 3);
}
