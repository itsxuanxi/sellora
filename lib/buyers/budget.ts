import {
  FALLBACK_PRICING,
  MIN_REMAINING_TO_START_MICROS,
  MODEL_PRICING,
  WEB_SEARCH_MICROS,
} from "@/lib/buyers/config";

/**
 * Agent cost accounting, in integer micro-dollars.
 *
 * Cache reads and writes are charged at the full input rate here. That
 * overstates spend slightly when caching helps; it never understates it,
 * which is the direction a budget has to err in.
 */

export interface Usage {
  input_tokens?: number;
  output_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
  server_tool_use?: { web_search_requests?: number } | null;
}

export function pricingFor(model: string) {
  return MODEL_PRICING[model] ?? FALLBACK_PRICING;
}

export function usageCostMicros(model: string, usage: Usage): number {
  const p = pricingFor(model);
  const input =
    (usage.input_tokens ?? 0) +
    (usage.cache_read_input_tokens ?? 0) +
    (usage.cache_creation_input_tokens ?? 0);
  const output = usage.output_tokens ?? 0;
  const searches = usage.server_tool_use?.web_search_requests ?? 0;
  return input * p.inputMicrosPerToken + output * p.outputMicrosPerToken + searches * WEB_SEARCH_MICROS;
}

export type BudgetDecision =
  | { ok: true; remainingMicros: number }
  | { ok: false; remainingMicros: number; message: string };

export function canStartRun(spentMicros: number, budgetCents: number): BudgetDecision {
  const budgetMicros = Math.max(0, budgetCents) * 10_000;
  const remaining = budgetMicros - spentMicros;
  if (budgetMicros === 0) {
    return { ok: false, remainingMicros: 0, message: "The monthly AI budget is set to $0. Raise it in Settings to run the agent." };
  }
  if (remaining < MIN_REMAINING_TO_START_MICROS) {
    return {
      ok: false,
      remainingMicros: Math.max(0, remaining),
      message: `This month's AI budget is used up (${formatMicros(spentMicros)} of ${formatMicros(budgetMicros)}). Raise it in Settings or wait for next month.`,
    };
  }
  return { ok: true, remainingMicros: remaining };
}

/** Mid-run: stop before the next turn if this run would overshoot. */
export function canContinue(spentBeforeRun: number, runSoFar: number, budgetCents: number): boolean {
  return spentBeforeRun + runSoFar < Math.max(0, budgetCents) * 10_000;
}

export function formatMicros(micros: number): string {
  const dollars = micros / 1_000_000;
  return dollars < 0.01 && dollars > 0 ? "<$0.01" : `$${dollars.toFixed(2)}`;
}

/** First instant of the current UTC month: the budget window. */
export function monthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}
