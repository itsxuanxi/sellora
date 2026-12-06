import { PRIORITY_BANDS, RECENT_CONTACT_DAYS } from "@/lib/buyers/config";
import type { BuyerScoreResult } from "@/lib/buyers/score";

/**
 * Exactly one recommended next action per buyer, with the reason.
 *
 * Ordered so that the honest answers come first: a buyer someone asked us to
 * leave alone is left alone; a buyer we know nothing checkable about is
 * researched before anyone is told to call; a buyer contacted last week is
 * given room. "Monitor" is a real recommendation, not a fallback.
 */

export type NextAction =
  | "contact_now"
  | "re_engage"
  | "research_more"
  | "verify_evidence"
  | "monitor"
  | "disqualify";

export const NEXT_ACTION_LABELS: Record<NextAction, string> = {
  contact_now: "Contact now",
  re_engage: "Re-engage",
  research_more: "Research more",
  verify_evidence: "Verify evidence",
  monitor: "Monitor",
  disqualify: "Disqualify",
};

export interface NextActionInput {
  score: BuyerScoreResult;
  /** 0–100 fit percentage after assessment (fit points ÷ max × 100). */
  fitPct: number;
  /** Discovery lifecycle; null for buyers a person added. */
  discoveryStatus: string | null;
  /** Suppression: opted out, do-not-contact, or explicitly rejected. */
  suppressed: boolean;
  /** Most recent outbound contact we know of. */
  lastContactedAt: Date | null;
  /** The buyer replied at any point after that contact. */
  repliedSinceContact: boolean;
  /** Once engaged, now dormant (recovery eligibility). */
  dormantEngaged: boolean;
  /** A usable signal occurred after the last contact. */
  newSignalSinceContact: boolean;
  /** A known contact with an email address exists. */
  hasContact: boolean;
  buyerTitles?: string | null;
  now: Date;
}

export interface NextActionResult {
  action: NextAction;
  reason: string;
}

const DAY = 86_400_000;

export function chooseNextAction(i: NextActionInput): NextActionResult {
  const { score } = i;

  if (i.suppressed) {
    return {
      action: "disqualify",
      reason: "On a suppression list or asked not to be contacted. Nothing will be suggested for this buyer.",
    };
  }
  if (i.discoveryStatus === "dismissed") {
    return { action: "disqualify", reason: "You dismissed this buyer." };
  }

  if (score.usableSignals === 0) {
    return score.inferredSignals > 0
      ? {
          action: "verify_evidence",
          reason: `${score.inferredSignals} signal${score.inferredSignals === 1 ? " is" : "s are"} the agent's inference with no checkable source. Verify before contacting.`,
        }
      : {
          action: "research_more",
          reason: "No buying signal on record yet. Run research to look for one before spending outreach on this buyer.",
        };
  }

  if (i.dormantEngaged && i.newSignalSinceContact) {
    return {
      action: "re_engage",
      reason: "They engaged before and went quiet; something has changed since your last contact. Draft a re-engagement that names it.",
    };
  }

  if (i.lastContactedAt && !i.repliedSinceContact) {
    const days = (i.now.getTime() - i.lastContactedAt.getTime()) / DAY;
    if (days < RECENT_CONTACT_DAYS && !i.newSignalSinceContact) {
      return {
        action: "monitor",
        reason: `Contacted ${Math.round(days)} day${Math.round(days) === 1 ? "" : "s"} ago without reply. Give it until day ${RECENT_CONTACT_DAYS} unless a new signal appears.`,
      };
    }
  }

  if (score.score >= PRIORITY_BANDS.contactNow) {
    const who = i.hasContact
      ? "the contact on file"
      : i.buyerTitles
        ? `a ${i.buyerTitles.split(",")[0].trim()}`
        : "the decision-maker";
    return {
      action: "contact_now",
      reason: `Score ${score.score} with ${score.confidence} confidence and an open window. Reach ${who} while it is current.`,
    };
  }

  if (score.score < PRIORITY_BANDS.monitor && i.fitPct < 40) {
    return {
      action: "disqualify",
      reason: `Low ICP fit (${Math.round(i.fitPct)}%) and weak intent. Suggest removing from the list unless you know something we don't.`,
    };
  }

  return {
    action: "monitor",
    reason:
      score.score >= PRIORITY_BANDS.monitor
        ? "Promising but not yet urgent. Selryn will keep watching for a time-bound signal."
        : "Not enough evidence of intent yet. Selryn will keep watching.",
  };
}
