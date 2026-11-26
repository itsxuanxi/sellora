import "server-only";
import { db } from "@/lib/db";
import { planOf } from "@/lib/billing";
import { getRankedBuyers } from "@/lib/intent/buyers";
import { DRAFTS_PER_RUN } from "@/lib/intent/limits";
import { createOutreachDraftForAccount } from "@/lib/intent/drafts";
import { computeIntentScore, type Confidence } from "@/lib/intent/scoring";
import { rescoreAccountForOrg } from "@/lib/intent/signals";

/**
 * The work Selryn does without being asked: keep scores current and have a
 * draft waiting for every buyer worth acting on.
 *
 * It prepares and stops. Nothing in this module sends, and it has no import
 * that could: approving a draft stays a person's click.
 */

export interface PrepareReport {
  drafted: number;
  failed: number;
  /** Buyers left on the local template because the AI allowance is used up. */
  overAllowance: number;
}

/**
 * AI actions still available this month. Counts model-written drafts as well
 * as sent email, because unattended drafting is real model spend.
 */
async function remainingAiActions(orgId: string, limit: number) {
  if (!Number.isFinite(limit)) return Infinity;
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const [drafts, emails] = await Promise.all([
    db.outreachDraft.count({
      where: { orgId, aiSource: "openai", createdAt: { gte: monthStart } },
    }),
    db.email.count({ where: { orgId, sentAt: { gte: monthStart } } }),
  ]);
  return Math.max(0, limit - drafts - emails);
}

export async function prepareBuyers(
  orgId: string,
  {
    limit = DRAFTS_PER_RUN,
    deadline = Infinity,
    accountId,
  }: { limit?: number; deadline?: number; accountId?: string } = {}
): Promise<PrepareReport> {
  const report: PrepareReport = { drafted: 0, failed: 0, overAllowance: 0 };
  const org = await db.organization.findUnique({
    where: { id: orgId },
    include: { settings: true, icpProfile: true },
  });
  // "Suggest only" means the person asked Selryn not to prepare work unprompted.
  if (!org || org.icpProfile?.autonomy === "suggest") return report;

  const { buyers } = await getRankedBuyers(orgId);
  const queued = buyers
    .filter((b) => b.stage === "queued" && (!accountId || b.id === accountId))
    .slice(0, limit);
  if (queued.length === 0) return report;

  let remaining = await remainingAiActions(orgId, planOf(org).limits.emailsPerMonth);

  for (const buyer of queued) {
    if (Date.now() > deadline) break;
    // Sample workspaces are anonymous and public, so they never call a model.
    const useModel = !org.isSample && !buyer.isSample && remaining > 0;
    if (!org.isSample && !buyer.isSample && remaining <= 0) report.overAllowance++;
    try {
      const draft = await createOutreachDraftForAccount(
        { orgId, org },
        buyer.campaignId,
        buyer.id,
        { useModel }
      );
      if (draft.aiSource === "openai") remaining--;
      report.drafted++;
    } catch (err) {
      console.error(`[autopilot] could not draft for account ${buyer.id}:`, err);
      report.failed++;
    }
  }
  return report;
}

/**
 * Evidence ages even when nothing new arrives. Rescores only the companies
 * whose score or confidence would actually change, so a daily run does not
 * pile up identical snapshots.
 */
export async function refreshScores(orgId: string, deadline = Infinity): Promise<number> {
  const accounts = await db.account.findMany({
    where: { orgId, buyingIntentScore: { not: null } },
    select: {
      id: true,
      buyingIntentScore: true,
      buyingIntentConfidence: true,
      buyingSignals: { where: { expired: false } },
    },
  });
  const now = new Date();
  let changed = 0;
  for (const a of accounts) {
    if (Date.now() > deadline) break;
    const result = computeIntentScore(
      a.buyingSignals
        .filter((s) => !s.expiresAt || s.expiresAt >= now)
        .map((s) => ({
          id: s.id,
          signalType: s.signalType,
          occurredAt: s.occurredAt,
          confidence: s.confidence as Confidence,
          expired: false,
        })),
      0,
      now
    );
    if (
      result.score === a.buyingIntentScore &&
      result.confidence === a.buyingIntentConfidence
    ) {
      continue;
    }
    await rescoreAccountForOrg(orgId, a.id);
    changed++;
  }
  return changed;
}
