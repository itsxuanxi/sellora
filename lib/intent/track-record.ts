import { intentBand, type IntentBand } from "@/lib/intent/presentation";

/**
 * Does the ranking agree with the person using it?
 *
 * A score cannot read a buyer's mind, and Selryn does not claim it can. What
 * it can do is be checked: each time someone marks a buyer relevant or not,
 * we compare that judgment with the band the buyer was in *at that moment*.
 * This module only counts. It makes no accuracy claim, and says nothing until
 * there are enough judgments for the counts to mean something.
 *
 * Pure and deterministic, like the scorer: the caller supplies judgments and
 * score snapshots, so the maths is testable without a database.
 */

export const POSITIVE_LABELS = ["relevant", "meeting_booked", "qualified", "won"] as const;
const NEGATIVE_LABELS = ["not_relevant"] as const;

/** Fewer judgments than this and any ratio is noise. */
export const MIN_JUDGMENTS = 6;
/** A comparison between two groups needs at least this many in each. */
export const MIN_PER_GROUP = 3;

export interface Judgment {
  accountId: string;
  label: string;
  createdAt: Date;
}

export interface SnapshotPoint {
  accountId: string;
  score: number;
  createdAt: Date;
}

export interface BandTally {
  judged: number;
  positive: number;
}

export interface TrackRecord {
  /** Distinct buyers judged, counting each buyer once by their latest judgment. */
  total: number;
  /** Judgments dropped because no score existed before them. */
  unscored: number;
  byBand: Record<IntentBand, BandTally>;
  high: BandTally;
  /** Medium and low together: everything Selryn ranked below High. */
  below: BandTally;
  enough: boolean;
  /** True when High and "below" each have enough judgments to be compared. */
  comparable: boolean;
  /** Fewer judgments needed before the panel says anything. */
  needed: number;
}

export type Judgment3 = "relevant" | "not_relevant" | null;

/**
 * The call a buyer is currently carrying, from their latest feedback label.
 * Stage labels (meeting booked, qualified, won) imply relevant.
 */
export function currentJudgment(latestLabel: string | null | undefined): Judgment3 {
  if (!latestLabel) return null;
  const p = isPositive(latestLabel);
  return p === null ? null : p ? "relevant" : "not_relevant";
}

function isPositive(label: string): boolean | null {
  if ((POSITIVE_LABELS as readonly string[]).includes(label)) return true;
  if ((NEGATIVE_LABELS as readonly string[]).includes(label)) return false;
  return null;
}

/** The score a buyer had when the judgment was made: the latest snapshot at or before it. */
function scoreAt(snapshots: SnapshotPoint[], when: Date): number | null {
  let best: SnapshotPoint | null = null;
  for (const s of snapshots) {
    if (s.createdAt.getTime() > when.getTime()) continue;
    if (!best || s.createdAt.getTime() > best.createdAt.getTime()) best = s;
  }
  return best ? best.score : null;
}

export function buildTrackRecord(
  judgments: Judgment[],
  snapshots: SnapshotPoint[]
): TrackRecord {
  const snapsByAccount = new Map<string, SnapshotPoint[]>();
  for (const s of snapshots) {
    const list = snapsByAccount.get(s.accountId) ?? [];
    list.push(s);
    snapsByAccount.set(s.accountId, list);
  }

  // One buyer counts once: their latest relevant/not-relevant call. Marking
  // "relevant" and later "won" must not double-count, and changing your mind
  // replaces the earlier call instead of adding to it.
  const latest = new Map<string, Judgment>();
  for (const j of judgments) {
    if (isPositive(j.label) === null) continue;
    const prev = latest.get(j.accountId);
    if (!prev || j.createdAt.getTime() >= prev.createdAt.getTime()) latest.set(j.accountId, j);
  }

  const byBand: Record<IntentBand, BandTally> = {
    high: { judged: 0, positive: 0 },
    medium: { judged: 0, positive: 0 },
    low: { judged: 0, positive: 0 },
  };
  let unscored = 0;

  for (const j of latest.values()) {
    const score = scoreAt(snapsByAccount.get(j.accountId) ?? [], j.createdAt);
    if (score === null) {
      unscored++;
      continue;
    }
    const band = intentBand(score);
    byBand[band].judged++;
    if (isPositive(j.label)) byBand[band].positive++;
  }

  const high = { ...byBand.high };
  const below = {
    judged: byBand.medium.judged + byBand.low.judged,
    positive: byBand.medium.positive + byBand.low.positive,
  };
  const total = high.judged + below.judged;
  const enough = total >= MIN_JUDGMENTS;
  const comparable = enough && high.judged >= MIN_PER_GROUP && below.judged >= MIN_PER_GROUP;

  return {
    total,
    unscored,
    byBand,
    high,
    below,
    enough,
    comparable,
    needed: Math.max(0, MIN_JUDGMENTS - total),
  };
}

/**
 * One honest sentence, or null when the counts cannot support one. It states
 * what happened ("4 of 5"), never a rate of accuracy or a prediction.
 */
export function trackRecordSentence(r: TrackRecord): string | null {
  if (!r.enough) return null;
  const hi = `${r.high.positive} of ${r.high.judged}`;
  const lo = `${r.below.positive} of ${r.below.judged}`;
  if (!r.comparable) {
    return `Of ${r.total} buyers you have judged, ${r.high.positive + r.below.positive} were relevant.`;
  }
  return `You marked ${hi} High-intent buyers relevant, against ${lo} ranked below High.`;
}
