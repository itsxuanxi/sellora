import {
  DIMENSION_MAX,
  FIT_ADJUSTMENT_LIMIT,
  FRESHNESS_BUCKETS,
  INFERRED_INTENT_WEIGHT,
  INFERRED_ONLY_SCORE_CAP,
  MIN_RELEVANCE,
  MULTIPLIER_BOUNDS,
  UNCITED_FIT_ADJUSTMENT_LIMIT,
  URGENCY_WINDOWS,
  BUYER_SCORE_VERSION,
  type Dimension,
} from "@/lib/buyers/config";
import type { EvidenceKind } from "@/lib/buyers/evidence";
import { SIGNAL_LABELS, type SignalType } from "@/lib/intent/config";
import { computeIntentScore, type Confidence } from "@/lib/intent/scoring";

/**
 * The buyer priority score, 0–100.
 *
 * Pure and deterministic. Five dimensions, each capped, each with a reason a
 * person can argue with. The agent's judgment enters in exactly two bounded
 * places — its cited ICP-fit assessment, and its relevance rating of each
 * signal to the agency's offering — and learned multipliers adjust signal
 * weights only after a person approved them. The model never writes the
 * number.
 */

export interface ScorableBuyerSignal {
  id: string;
  signalType: string;
  title: string;
  occurredAt: Date;
  confidence: Confidence;
  expired: boolean;
  evidenceKind: EvidenceKind | string;
  relevance?: number | null;
}

export interface FitAssessment {
  /** Fit-percentage adjustment the agent proposed, before bounding. */
  adjustment: number;
  reasons: string[];
  /** How many cited sources back the assessment. */
  citations: number;
}

export interface BuyerScoreInput {
  /** Deterministic ICP match, 0–100 (lib/agent-ai.ts scoreAccount). */
  baseFit: number;
  baseFitReasons?: string[];
  hasIcp: boolean;
  fitAssessment?: FitAssessment | null;
  signals: ScorableBuyerSignal[];
  /** Approved learned multipliers by signal type. */
  multipliers?: Record<string, number> | null;
  now: Date;
}

export interface BuyerScoreComponent {
  dimension: Dimension;
  points: number;
  maxPoints: number;
  reason: string;
  signalId?: string | null;
}

export interface BuyerScoreResult {
  score: number;
  confidence: Confidence;
  components: BuyerScoreComponent[];
  whyNow: string[];
  /** Set when a cap applied, with the reason. */
  cappedBecause: string | null;
  usableSignals: number;
  verifiedSignals: number;
  inferredSignals: number;
  version: number;
}

const DAY = 86_400_000;
const ageDays = (d: Date, now: Date) => Math.max(0, (now.getTime() - d.getTime()) / DAY);
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

function label(t: string): string {
  return SIGNAL_LABELS[t as SignalType] ?? t.replace(/_/g, " ");
}

function ago(days: number): string {
  const d = Math.round(days);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  return `${d} days ago`;
}

/** Signals that may argue for action: verified, reported or demo. */
function isUsable(s: ScorableBuyerSignal): boolean {
  return s.evidenceKind !== "inferred";
}

function isRelevant(s: ScorableBuyerSignal): boolean {
  return s.relevance == null || s.relevance >= MIN_RELEVANCE;
}

function multiplierFor(multipliers: Record<string, number> | null | undefined, t: string): number {
  const m = multipliers?.[t];
  if (typeof m !== "number" || !Number.isFinite(m)) return 1;
  return clamp(m, MULTIPLIER_BOUNDS.min, MULTIPLIER_BOUNDS.max);
}

export function computeBuyerScore(input: BuyerScoreInput): BuyerScoreResult {
  const { now } = input;
  const active = input.signals.filter((s) => !s.expired);
  const usable = active.filter(isUsable);
  const inferred = active.filter((s) => !isUsable(s));
  const verified = active.filter((s) => s.evidenceKind === "verified");
  const components: BuyerScoreComponent[] = [];

  // ── Fit ──────────────────────────────────────────────────────────────
  let fitPct = clamp(input.baseFit, 0, 100);
  const fitNotes: string[] = [];
  if (!input.hasIcp) fitNotes.push("no ICP defined yet, fit assumed neutral");
  else fitNotes.push(`ICP match ${Math.round(fitPct)}%`);
  if (input.fitAssessment) {
    const limit = input.fitAssessment.citations > 0 ? FIT_ADJUSTMENT_LIMIT : UNCITED_FIT_ADJUSTMENT_LIMIT;
    const adj = Math.round(clamp(input.fitAssessment.adjustment, -limit, limit));
    if (adj !== 0) {
      fitPct = clamp(fitPct + adj, 0, 100);
      fitNotes.push(
        `agent assessment ${adj > 0 ? "+" : ""}${adj}${input.fitAssessment.citations > 0 ? ` (${input.fitAssessment.citations} cited source${input.fitAssessment.citations === 1 ? "" : "s"})` : " (uncited, limited)"}`
      );
    }
  }
  const fitPoints = Math.round((fitPct / 100) * DIMENSION_MAX.fit);
  components.push({
    dimension: "fit",
    points: fitPoints,
    maxPoints: DIMENSION_MAX.fit,
    reason: `Fit: ${fitNotes.join("; ")}.`,
  });

  // ── Intent ───────────────────────────────────────────────────────────
  const relevantForIntent = active.filter(isRelevant);
  const intent = computeIntentScore(
    relevantForIntent.map((s) => ({
      id: s.id,
      signalType: s.signalType,
      occurredAt: s.occurredAt,
      confidence: s.confidence,
      expired: s.expired,
    })),
    0,
    now
  );
  const byId = new Map(relevantForIntent.map((s) => [s.id, s]));
  let intentRaw = 0;
  const intentNotes: string[] = [];
  for (const c of intent.components) {
    if (!c.signalId) continue;
    const s = byId.get(c.signalId);
    if (!s) continue;
    const m = multiplierFor(input.multipliers, s.signalType);
    const w = isUsable(s) ? 1 : INFERRED_INTENT_WEIGHT;
    const pts = c.points * m * w;
    intentRaw += pts;
    if (m !== 1) intentNotes.push(`${label(s.signalType)} weighted ×${m.toFixed(2)} from feedback`);
  }
  const intentPct = clamp(intentRaw, 0, 100);
  const intentPoints = Math.round((intentPct / 100) * DIMENSION_MAX.intent);
  const irrelevant = active.length - relevantForIntent.length;
  components.push({
    dimension: "intent",
    points: intentPoints,
    maxPoints: DIMENSION_MAX.intent,
    reason:
      relevantForIntent.length === 0
        ? "Intent: no qualifying buying signals yet."
        : `Intent: ${relevantForIntent.length} active signal${relevantForIntent.length === 1 ? "" : "s"}${inferred.length ? `, inferred ones at half weight` : ""}${irrelevant ? `; ${irrelevant} judged unrelated to your offering left out` : ""}${intentNotes.length ? `; ${intentNotes.join(", ")}` : ""}.`,
  });

  // ── Urgency ──────────────────────────────────────────────────────────
  type Window = { s: ScorableBuyerSignal; days: number; window: number };
  const open: Window[] = [];
  for (const s of usable.filter(isRelevant)) {
    const window = URGENCY_WINDOWS[s.signalType as SignalType];
    if (!window) continue;
    const days = ageDays(s.occurredAt, now);
    if (days <= window) open.push({ s, days, window });
  }
  open.sort((a, b) => a.days / a.window - b.days / b.window);
  let urgencyPoints = 0;
  let urgencyReason = "Urgency: no time-bound event is open right now.";
  if (open.length > 0) {
    const top = open[0];
    urgencyPoints = top.days <= top.window / 2 ? 10 : 6;
    const distinct = new Set(open.map((o) => o.s.signalType)).size;
    if (distinct >= 2) urgencyPoints += 5;
    urgencyReason = `Urgency: ${label(top.s.signalType).toLowerCase()} ${ago(top.days)}, a window that typically stays open ~${top.window} days${distinct >= 2 ? `; ${distinct} separate time-bound events` : ""}.`;
  }
  urgencyPoints = Math.min(urgencyPoints, DIMENSION_MAX.urgency);
  components.push({
    dimension: "urgency",
    points: urgencyPoints,
    maxPoints: DIMENSION_MAX.urgency,
    reason: urgencyReason,
    signalId: open[0]?.s.id ?? null,
  });

  // ── Freshness ────────────────────────────────────────────────────────
  const newest = [...usable].sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())[0];
  let freshPoints = 0;
  let freshReason = "Freshness: no verified or reported evidence to date.";
  if (newest) {
    const d = ageDays(newest.occurredAt, now);
    freshPoints = FRESHNESS_BUCKETS.find((b) => d <= b.maxAgeDays)?.points ?? 0;
    freshReason = `Freshness: newest evidence is from ${ago(d)} (${newest.title}).`;
  }
  components.push({
    dimension: "freshness",
    points: freshPoints,
    maxPoints: DIMENSION_MAX.freshness,
    reason: freshReason,
    signalId: newest?.id ?? null,
  });

  // ── Reliability ──────────────────────────────────────────────────────
  let reliabilityPoints = 0;
  let reliabilityReason = "Reliability: no evidence yet.";
  if (active.length > 0) {
    reliabilityPoints = Math.round((usable.length / active.length) * DIMENSION_MAX.reliability);
    reliabilityReason = `Reliability: ${verified.length} verified from cited sources, ${usable.length - verified.length} reported, ${inferred.length} inferred.`;
  }
  components.push({
    dimension: "reliability",
    points: reliabilityPoints,
    maxPoints: DIMENSION_MAX.reliability,
    reason: reliabilityReason,
  });

  // ── Total, caps, confidence ──────────────────────────────────────────
  let score = clamp(
    components.reduce((sum, c) => sum + c.points, 0),
    0,
    100
  );
  let cappedBecause: string | null = null;
  if (usable.length === 0 && score > INFERRED_ONLY_SCORE_CAP) {
    score = INFERRED_ONLY_SCORE_CAP;
    cappedBecause = `Capped at ${INFERRED_ONLY_SCORE_CAP}: no verified or reported evidence yet, only inference.`;
  }

  const distinctUsable = new Set(usable.map((s) => s.signalType)).size;
  let confidence: Confidence = "low";
  if (distinctUsable >= 2 && verified.length >= 1 && input.hasIcp) confidence = "high";
  else if (usable.length >= 1) confidence = "medium";

  // ── Why now: concrete, evidence-first ────────────────────────────────
  const whyNow: string[] = [];
  for (const o of open.slice(0, 2)) {
    whyNow.push(`${o.s.title} — ${ago(o.days)}${o.s.evidenceKind === "verified" ? " (cited source)" : ""}.`);
  }
  if (whyNow.length < 3 && newest && !open.some((o) => o.s.id === newest.id)) {
    whyNow.push(`${newest.title} — ${ago(ageDays(newest.occurredAt, now))}.`);
  }
  // Fit supports a reason to act; it is never the reason on its own.
  if (whyNow.length > 0 && whyNow.length < 3 && fitPct >= 70 && input.hasIcp) {
    whyNow.push(`Strong ICP fit (${Math.round(fitPct)}%).`);
  }
  if (whyNow.length === 0) {
    whyNow.push(
      inferred.length > 0
        ? "Only inferred signals so far — verify before acting."
        : "No buying signal yet; fit alone is not a reason to reach out today."
    );
  }

  return {
    score: Math.round(score),
    confidence,
    components,
    whyNow,
    cappedBecause,
    usableSignals: usable.length,
    verifiedSignals: verified.length,
    inferredSignals: inferred.length,
    version: BUYER_SCORE_VERSION,
  };
}
