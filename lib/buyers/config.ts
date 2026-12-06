import type { SignalType } from "@/lib/intent/config";

/**
 * Every tunable number in the Buyer Intelligence layer. If you are retuning
 * how buyers are ranked, this is the file to change — and bump the version,
 * because every BuyerScoreSnapshot records the version it was computed under.
 */

// v1 — five dimensions: fit, intent, urgency, freshness, reliability.
export const BUYER_SCORE_VERSION = 1;

/** Maximum points per dimension. They sum to 100. */
export const DIMENSION_MAX = {
  fit: 30,
  intent: 30,
  urgency: 15,
  freshness: 15,
  reliability: 10,
} as const;

export type Dimension = keyof typeof DIMENSION_MAX;

/**
 * How far the agent's cited fit assessment may move the deterministic ICP
 * match, in fit-percentage points. An assessment with no citation moves it
 * at most half as far: judgment without evidence is worth less.
 */
export const FIT_ADJUSTMENT_LIMIT = 15;
export const UNCITED_FIT_ADJUSTMENT_LIMIT = 7;

/**
 * Inferred evidence (the agent's reasoning without a checkable source) counts
 * at this fraction in the intent dimension and not at all for urgency or
 * freshness. A buyer with *only* inferred evidence is capped below.
 */
export const INFERRED_INTENT_WEIGHT = 0.5;
export const INFERRED_ONLY_SCORE_CAP = 40;

/**
 * A signal the agent judged irrelevant to the agency's offering (relevance
 * below this) is left out of intent and urgency. It stays visible as
 * evidence; it just does not argue for a call.
 */
export const MIN_RELEVANCE = 30;

/**
 * Urgency: events that open a window. The number is how many days the window
 * stays open — after that the event is history, still evidence of fit but no
 * longer a reason to act this week.
 */
export const URGENCY_WINDOWS: Partial<Record<SignalType, number>> = {
  agency_search: 45,
  marketing_leader_change: 90,
  marketing_hire: 45,
  rebrand_or_relaunch: 60,
  funding_round: 90,
  leadership_change: 90,
  new_hiring_leader: 90,
  new_region: 120,
  product_launch: 60,
  job_surge: 30,
  hiring_velocity_up: 30,
  demo_requested: 14,
  pricing_page_viewed: 14,
  proposal_opened: 14,
};

/** Freshness of the newest usable (verified or reported) signal. */
export const FRESHNESS_BUCKETS: { maxAgeDays: number; points: number }[] = [
  { maxAgeDays: 7, points: 15 },
  { maxAgeDays: 30, points: 11 },
  { maxAgeDays: 60, points: 7 },
  { maxAgeDays: 120, points: 3 },
  { maxAgeDays: Infinity, points: 0 },
];

/** Bands used by the dashboard and the next-action rules. */
export const PRIORITY_BANDS = { contactNow: 65, monitor: 40 } as const;

/** A buyer contacted this recently without reply is given room, not chased. */
export const RECENT_CONTACT_DAYS = 14;

// ── Learning (lib/buyers/learning.ts) ──────────────────────────────────────

/** Learned per-signal multipliers are clamped to this range. */
export const MULTIPLIER_BOUNDS = { min: 0.6, max: 1.4 } as const;
/** A single proposal may move a multiplier at most this far. */
export const MAX_MULTIPLIER_STEP = 0.2;
/** Below this many labelled observations a signal type is not adjusted. */
export const MIN_OBSERVATIONS = 5;
/** Changes smaller than this are not worth proposing. */
export const MIN_MEANINGFUL_CHANGE = 0.05;

// ── Agent cost controls ────────────────────────────────────────────────────

export const DEFAULT_MODEL = "claude-sonnet-5-5";

/**
 * Price per token in millionths of a US dollar (so integer arithmetic stays
 * exact). From the published API price list: Sonnet 5.5 is $2 / $10 per
 * million input / output tokens.
 *
 * An unknown model is priced at the most expensive rate in the table. Over-
 * estimating spend stops a run early; under-estimating it spends a
 * customer's money they did not budget.
 */
export const MODEL_PRICING: Record<string, { inputMicrosPerToken: number; outputMicrosPerToken: number }> = {
  "claude-sonnet-5-5": { inputMicrosPerToken: 2, outputMicrosPerToken: 10 },
  "claude-sonnet-5": { inputMicrosPerToken: 2, outputMicrosPerToken: 10 },
  "claude-haiku-4-5-20251001": { inputMicrosPerToken: 1, outputMicrosPerToken: 5 },
};
export const FALLBACK_PRICING = { inputMicrosPerToken: 10, outputMicrosPerToken: 50 };

/** Web search: $10 per 1,000 searches. */
export const WEB_SEARCH_MICROS = 10_000;

/** Per-run ceilings, independent of the monthly budget. */
export const RUN_LIMITS = {
  discover: { maxTurns: 12, maxSearches: 10, maxOutputTokens: 4096, maxBuyers: 8 },
  research: { maxTurns: 8, maxSearches: 6, maxOutputTokens: 4096, maxBuyers: 1 },
  monitor: { maxTurns: 6, maxSearches: 4, maxOutputTokens: 3072, maxBuyers: 1 },
  recover: { maxTurns: 6, maxSearches: 4, maxOutputTokens: 3072, maxBuyers: 1 },
} as const;

export type RunKind = keyof typeof RUN_LIMITS;

/**
 * Before a run starts, the remaining budget must cover this much. A
 * discovery run with ten searches costs roughly $0.10 in searches plus
 * tokens; this keeps a nearly-exhausted budget from starting work it cannot
 * finish.
 */
export const MIN_REMAINING_TO_START_MICROS = 250_000; // $0.25

/** Scheduled monitoring: buyers re-checked per workspace per cron tick. */
export const MONITOR_BATCH = 3;
/** A buyer is not re-monitored more often than this. */
export const MONITOR_INTERVAL_DAYS = 7;
