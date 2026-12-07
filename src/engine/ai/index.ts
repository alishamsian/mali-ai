import type { ToolContext } from './context';
import type { Fact } from './facts';
import { routeQuestion } from './intents/router';
import { narrate, type FormatMoney } from './narrate/fa';
import { runTool, type ToolCall } from './tools/registry';

export type AssistantAnswer =
  | { status: 'answered'; source: 'local'; call: ToolCall; fact: Fact; text: string }
  | { status: 'empty'; text: string }
  /** Nothing local understood it; the caller may hand it to the AI gateway. */
  | { status: 'unrecognized'; text: string };

/** Answer from this device alone: route, run the tool, narrate the fact. Free and offline. */
export function askAssistant(question: string, ctx: ToolContext, formatMoney?: FormatMoney): AssistantAnswer {
  if (!question.trim()) {
    return { status: 'empty', text: 'سؤالت را بنویس؛ فقط از دادهٔ همین حساب جواب می‌دهم.' };
  }
  const call = routeQuestion(question);
  if (!call) {
    return {
      status: 'unrecognized',
      text: 'این سؤال را هنوز نمی‌فهمم و عددی از خودم نمی‌سازم. مثلاً بپرس «این ماه چقدر خرج کردم؟»',
    };
  }
  return answerCall(call, ctx, formatMoney);
}

/** Runs a call that is already known to be valid, from the router or a checked gateway reply. */
export function answerCall(call: ToolCall, ctx: ToolContext, formatMoney?: FormatMoney): AssistantAnswer {
  const fact = runTool(call, ctx);
  return { status: 'answered', source: 'local', call, fact, text: narrate(fact, formatMoney) };
}

export type { ToolContext } from './context';
export type { Fact, FactKind, Period, SummaryFocus } from './facts';
export { normalizeQuestion, routeQuestion } from './intents/router';
export { narrate } from './narrate/fa';
export type { FormatMoney } from './narrate/fa';
export { describeTools, isToolCall, type ParamSpec, type ToolCall, type ToolName } from './tools/registry';
