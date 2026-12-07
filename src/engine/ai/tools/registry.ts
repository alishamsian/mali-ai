import type { CategoryId } from '../../../types/finance';
import { CATEGORY_IDS } from '../../../constants/categories';
import type { ToolContext } from '../context';
import type { Fact, Period, SummaryFocus } from '../facts';
import { balance, lastTransaction, reviewQueue, topMerchants } from './ledgerTools';
import { categorySpend, forecast, monthChange, monthSummary, safeToSpend, topCategories, transfers } from './monthTools';

type NoArgs = Record<string, never>;

/**
 * Every question the assistant can answer, as a typed call. The local router builds these
 * directly; a language model (later) may only propose one, which `isToolCall` checks first.
 */
export type ToolCall =
  | { tool: 'monthSummary'; args: { period: Period; focus: SummaryFocus } }
  | { tool: 'categorySpend'; args: { period: Period; category: CategoryId } }
  | { tool: 'topCategories'; args: { period: Period; limit: number } }
  | { tool: 'transfers'; args: { period: Period } }
  | { tool: 'forecast'; args: NoArgs }
  | { tool: 'safeToSpend'; args: NoArgs }
  | { tool: 'monthChange'; args: NoArgs }
  | { tool: 'topMerchants'; args: { days: number } }
  | { tool: 'balance'; args: NoArgs }
  | { tool: 'reviewQueue'; args: NoArgs }
  | { tool: 'lastTransaction'; args: NoArgs };

export type ToolName = ToolCall['tool'];
type ArgsOf<N extends ToolName> = Extract<ToolCall, { tool: N }>['args'];

export type ParamSpec =
  | { type: 'enum'; values: readonly string[]; description: string }
  | { type: 'integer'; min: number; max: number; description: string };

type ToolDefinition<N extends ToolName> = {
  description: string;
  params: { [K in keyof ArgsOf<N>]-?: ParamSpec };
  run: (args: ArgsOf<N>, ctx: ToolContext) => Fact;
};

const PERIOD: ParamSpec = { type: 'enum', values: ['current', 'previous'], description: 'Financial month' };

const TOOLS: { [N in ToolName]: ToolDefinition<N> } = {
  monthSummary: {
    description: 'Income, spending and savings of a financial month.',
    params: {
      period: PERIOD,
      focus: {
        type: 'enum',
        values: ['expense', 'income', 'savings', 'overview'],
        description: 'Figure the user asked about',
      },
    },
    run: monthSummary,
  },
  categorySpend: {
    description: 'Spending in one category during a financial month.',
    params: { period: PERIOD, category: { type: 'enum', values: CATEGORY_IDS, description: 'Category id' } },
    run: categorySpend,
  },
  topCategories: {
    description: 'Categories with the most spending in a financial month.',
    params: { period: PERIOD, limit: { type: 'integer', min: 1, max: 5, description: 'How many rows' } },
    run: topCategories,
  },
  transfers: {
    description: 'Moves between the user’s own accounts in a financial month.',
    params: { period: PERIOD },
    run: transfers,
  },
  forecast: { description: 'Projected spending at the end of this month.', params: {}, run: forecast },
  safeToSpend: { description: 'How much can still be spent today.', params: {}, run: safeToSpend },
  monthChange: {
    description: 'This month so far vs the same days of last month, and the biggest movers.',
    params: {},
    run: monthChange,
  },
  topMerchants: {
    description: 'Where the user spends most often, by merchant.',
    params: { days: { type: 'integer', min: 7, max: 365, description: 'Look-back window in days' } },
    run: topMerchants,
  },
  balance: { description: 'Total balance of all accounts.', params: {}, run: balance },
  reviewQueue: { description: 'Transactions waiting for review and unknown SMS.', params: {}, run: reviewQueue },
  lastTransaction: { description: 'The most recent transaction.', params: {}, run: lastTransaction },
};

export function runTool<N extends ToolName>(call: { tool: N; args: ArgsOf<N> }, ctx: ToolContext): Fact {
  const definition: ToolDefinition<N> = TOOLS[call.tool];
  return definition.run(call.args, ctx);
}

/** The tool list in a JSON-friendly shape, for describing the tools to a language model. */
export function describeTools() {
  return Object.keys(TOOLS).filter(isToolName).map(name => {
    const params: Record<string, ParamSpec> = TOOLS[name].params;
    return { name, description: TOOLS[name].description, params };
  });
}

function isToolName(value: unknown): value is ToolName {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(TOOLS, value);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function matchesSpec(value: unknown, spec: ParamSpec): boolean {
  switch (spec.type) {
    case 'enum':
      return typeof value === 'string' && spec.values.includes(value);
    case 'integer':
      return Number.isInteger(value) && Number(value) >= spec.min && Number(value) <= spec.max;
  }
}

/** Boundary check for calls that did not come from our own code. Unknown keys are refused. */
export function isToolCall(value: unknown): value is ToolCall {
  if (!isRecord(value) || !isToolName(value.tool) || !isRecord(value.args)) {
    return false;
  }
  const params: Record<string, ParamSpec> = TOOLS[value.tool].params;
  const args = value.args;
  const names = Object.keys(params);
  return (
    Object.keys(args).every(key => names.includes(key)) &&
    names.every(name => matchesSpec(args[name], params[name]))
  );
}
