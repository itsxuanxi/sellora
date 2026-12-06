import {
  MAX_MULTIPLIER_STEP,
  MIN_MEANINGFUL_CHANGE,
  MIN_OBSERVATIONS,
  MULTIPLIER_BOUNDS,
} from "@/lib/buyers/config";

/**
 * Controlled learning from customer feedback.
 *
 * The question it answers: when a buyer carried signal type X, did the
 * agency find that buyer worth its time more or less often than buyers in
 * general? Types that keep producing good buyers earn more weight; types
 * that keep producing "not relevant" earn less.
 *
 * Controls, because a learner that can rewrite its own scoring unsupervised
 * will eventually learn something stupid from five clicks:
 *  - It only *proposes*. A person applies the proposal (ScoringProfile).
 *  - Multipliers stay within MULTIPLIER_BOUNDS.
 *  - One proposal moves any multiplier at most MAX_MULTIPLIER_STEP.
 *  - A type needs MIN_OBSERVATIONS labelled buyers before it is touched.
 *  - Rates are Laplace-smoothed so three lucky outcomes are not a law.
 *
 * Pure.
 */

export type FeedbackLabel = "relevant" | "not_relevant" | "meeting_booked" | "qualified" | "won";

const POSITIVE = new Set<string>(["relevant", "meeting_booked", "qualified", "won"]);
const NEGATIVE = new Set<string>(["not_relevant"]);

export interface LabelledBuyer {
  accountId: string;
  /** The most decisive label for the buyer (won beats relevant, etc.). */
  label: string;
  /** Signal types present on the buyer when the feedback was given. */
  signalTypes: string[];
}

export interface MultiplierChange {
  signalType: string;
  from: number;
  to: number;
  observations: number;
  positiveRate: number;
  baselineRate: number;
  because: string;
}

export interface LearningProposal {
  multipliers: Record<string, number>;
  changes: MultiplierChange[];
  basedOnFeedback: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function proposeMultipliers(
  buyers: LabelledBuyer[],
  current: Record<string, number>
): LearningProposal {
  const labelled = buyers.filter((b) => POSITIVE.has(b.label) || NEGATIVE.has(b.label));
  const positives = labelled.filter((b) => POSITIVE.has(b.label)).length;
  const baseline = (positives + 1) / (labelled.length + 2);

  const stats = new Map<string, { pos: number; n: number }>();
  for (const b of labelled) {
    for (const t of new Set(b.signalTypes)) {
      const s = stats.get(t) ?? { pos: 0, n: 0 };
      s.n += 1;
      if (POSITIVE.has(b.label)) s.pos += 1;
      stats.set(t, s);
    }
  }

  const multipliers: Record<string, number> = { ...current };
  const changes: MultiplierChange[] = [];

  for (const [type, s] of [...stats.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (s.n < MIN_OBSERVATIONS) continue;
    const rate = (s.pos + 1) / (s.n + 2);
    const from = current[type] ?? 1;
    // Target: relative lift over baseline, damped by half, within bounds.
    const lift = baseline > 0 ? rate / baseline : 1;
    const target = Math.min(MULTIPLIER_BOUNDS.max, Math.max(MULTIPLIER_BOUNDS.min, 1 + (lift - 1) * 0.5));
    const step = Math.max(-MAX_MULTIPLIER_STEP, Math.min(MAX_MULTIPLIER_STEP, target - from));
    const to = round2(from + step);
    if (Math.abs(to - from) < MIN_MEANINGFUL_CHANGE) continue;
    multipliers[type] = to;
    changes.push({
      signalType: type,
      from,
      to,
      observations: s.n,
      positiveRate: round2(rate),
      baselineRate: round2(baseline),
      because: `${s.pos} of ${s.n} buyers with this signal were marked worthwhile, against ${Math.round(baseline * 100)}% across all labelled buyers.`,
    });
  }

  return { multipliers, changes, basedOnFeedback: labelled.length };
}

/** The most decisive label per buyer: won > qualified > meeting > relevant > not_relevant. */
const LABEL_RANK: Record<string, number> = {
  won: 5,
  qualified: 4,
  meeting_booked: 3,
  relevant: 2,
  not_relevant: 1,
};

export function decisiveLabel(labels: string[]): string | null {
  let best: string | null = null;
  for (const l of labels) {
    if ((LABEL_RANK[l] ?? 0) > (best ? LABEL_RANK[best] ?? 0 : 0)) best = l;
  }
  return best;
}
