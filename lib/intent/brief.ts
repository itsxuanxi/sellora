import type { EvidenceBasis, FitLabel, IntentBand } from "@/lib/intent/presentation";

/**
 * The prepared brief: what Selryn checks on a buyer before it asks a person to
 * decide.
 *
 * Pure and deterministic, so the homepage, the app and the automatic
 * preparation all read the same rules. A check that cannot be answered stays
 * open and says what is missing; nothing is filled in with a guess.
 */

export interface BriefCheck {
  key: "recent" | "sourced" | "contact" | "email" | "fit";
  label: string;
  passed: boolean;
  detail: string;
  /** An open blocking check stops Selryn drafting until a person fixes it. */
  blocking: boolean;
}

/** Evidence newer than this counts as a current reason to write. */
export const RECENT_DAYS = 14;

export function checkBuyer(input: {
  evidence: { basis: EvidenceBasis; occurredAt: Date }[];
  contact: { name: string; email?: string | null } | null;
  fit: FitLabel;
  now?: Date;
}): BriefCheck[] {
  const now = input.now ?? new Date();
  const recent = input.evidence.filter(
    (e) => now.getTime() - e.occurredAt.getTime() <= RECENT_DAYS * 86_400_000
  ).length;
  const facts = input.evidence.filter((e) => e.basis === "observed").length;
  const contact = input.contact;
  const email = contact?.email?.trim();

  return [
    {
      key: "recent",
      label: "A current reason",
      passed: recent > 0,
      detail:
        recent > 0
          ? `${recent} signal(s) from the last ${RECENT_DAYS} days.`
          : `Nothing from the last ${RECENT_DAYS} days.`,
      blocking: false,
    },
    {
      key: "sourced",
      label: "A fact, not only estimates",
      passed: facts > 0,
      detail: facts > 0 ? `${facts} sourced fact(s) on record.` : "Every signal here is an estimate.",
      blocking: false,
    },
    {
      key: "contact",
      label: "Someone to contact",
      passed: Boolean(contact),
      detail: contact ? contact.name : "No contact on record. Add the person who decides.",
      blocking: true,
    },
    {
      key: "email",
      label: "An email address",
      passed: Boolean(email),
      detail: email ? email : "No email on record for the contact.",
      blocking: true,
    },
    {
      key: "fit",
      label: "Fits your ideal customer",
      passed: input.fit === "Strong" || input.fit === "Partial",
      detail:
        input.fit === "Unknown"
          ? "Not enough company details to check."
          : input.fit === "Weak"
            ? "Does not match the profile you described."
            : `${input.fit} match.`,
      blocking: false,
    },
  ];
}

export type BriefStage =
  /** A draft is waiting for the person to approve, edit or reject. */
  | "ready"
  /** Something is missing that only the person can supply. */
  | "needs_you"
  /** Nothing is missing; the draft has not been written yet. */
  | "queued"
  /** Already decided; waits for new evidence. */
  | "decided"
  /** Not enough evidence, or the person said it is not relevant. */
  | "watching";

export interface DraftState {
  status: string;
  insufficientEvidence: boolean;
  updatedAt: Date;
}

/**
 * A waiting draft is out of date when a signal reached Selryn after the draft
 * was last written or edited.
 */
export function isDraftOutdated(draft: DraftState | null, newestDetectedAt: Date | null): boolean {
  return Boolean(draft?.status === "DRAFT" && newestDetectedAt && newestDetectedAt > draft.updatedAt);
}

interface StageInput {
  band: IntentBand;
  judgment: "relevant" | "not_relevant" | null;
  checks: BriefCheck[];
  draft: DraftState | null;
  /** When the newest signal reached Selryn (not when it happened). */
  newestDetectedAt: Date | null;
}

export function briefStage(input: StageInput): BriefStage {
  const { draft } = input;
  if (input.band === "low" || input.judgment === "not_relevant") return "watching";
  const blocked = input.checks.some((c) => c.blocking && !c.passed);
  if (draft?.status === "DRAFT") {
    return blocked || draft.insufficientEvidence ? "needs_you" : "ready";
  }
  // A sent or rejected draft is a decision. Only evidence that arrived after it
  // reopens the buyer, so a rejection is never undone by the next daily run.
  if (draft && !(input.newestDetectedAt && input.newestDetectedAt > draft.updatedAt)) {
    return "decided";
  }
  return blocked ? "needs_you" : "queued";
}

export const STAGE_LABEL: Record<BriefStage, string> = {
  ready: "Ready for your decision",
  needs_you: "Needs something from you",
  queued: "Waiting to be drafted",
  decided: "Decided",
  watching: "Watching",
};
