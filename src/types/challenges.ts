export type ChallengeTemplateId =
  | 'noSpend30'
  | 'week52'
  | 'weekendNoSpend'
  | 'subsCleanup'
  | 'cashOnly'
  | 'homeCoffee'
  | 'step50k';

/** How a day (or, for weekly challenges, a week) went. */
export type ChallengeMark = 'ok' | 'slip';

export interface Challenge {
  id: string;
  templateId: ChallengeTemplateId;
  startedAt: string;
  status: 'active' | 'done' | 'quit';
  /** Jalali «YYYY-MM-DD» of the day (weekly: the week's first day) → how it went. */
  marks: Record<string, ChallengeMark>;
  endedAt?: string;
  createdAt: string;
  updatedAt: string;
}
