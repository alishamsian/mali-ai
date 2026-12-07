import type { CategoryId } from '../../types/finance';

/** Which financial month a figure belongs to. */
export type Period = 'current' | 'previous';

/** Which figure of a month summary the user asked about. */
export type SummaryFocus = 'expense' | 'income' | 'savings' | 'overview';

export type CategoryAmount = {
  category: CategoryId;
  label: string;
  amountRial: number;
};

/**
 * What a tool found, as data. Every number here comes from the tested engines, never from
 * a language model: a model may only choose the tool and its arguments.
 */
export type Fact =
  | {
      kind: 'monthSummary';
      period: Period;
      focus: SummaryFocus;
      incomeRial: number;
      expenseRial: number;
      savingsRial: number;
    }
  | { kind: 'categorySpend'; period: Period; category: CategoryId; label: string; amountRial: number }
  | { kind: 'topCategories'; period: Period; rows: CategoryAmount[] }
  | {
      kind: 'forecast';
      spentRial: number;
      projectedRial: number;
      lowRial: number;
      highRial: number;
      lastMonthRial: number;
      daysLeft: number;
    }
  | { kind: 'safeToSpend'; basis: 'budget' | 'income' | 'none'; capRial: number; leftRial: number }
  | {
      kind: 'monthChange';
      currentRial: number;
      previousRial: number;
      deltaRial: number;
      movers: (CategoryAmount & { deltaRial: number })[];
    }
  | { kind: 'topMerchants'; days: number; rows: { name: string; count: number; totalRial: number }[] }
  | { kind: 'balance'; totalRial: number; accountCount: number }
  | { kind: 'reviewQueue'; reviewCount: number; unknownSmsCount: number }
  | { kind: 'transfers'; period: Period; count: number; totalRial: number }
  | { kind: 'lastTransaction'; merchant: string | null; amountRial: number; date: string; isIncome: boolean }
  | { kind: 'noData'; topic: string };

export type FactKind = Fact['kind'];
