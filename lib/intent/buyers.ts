import "server-only";
import { db } from "@/lib/db";
import { SIGNAL_LABELS, signalFamily, type SignalType } from "@/lib/intent/config";
import { currentJudgment, type Judgment3 } from "@/lib/intent/track-record";
import {
  classifyEvidence,
  freshness,
  icpCriteria,
  icpFit,
  intentBand,
  readinessIndicator,
  recencyLabel,
  recommendNextAction,
  timelineIndicator,
  type EvidenceBasis,
  type Freshness,
  type IcpCriteria,
  type IcpFit,
  type IntentBand,
  type Indicator,
  type NextAction,
} from "@/lib/intent/presentation";
import { briefStage, checkBuyer, isDraftOutdated, type BriefCheck, type BriefStage } from "@/lib/intent/brief";

/**
 * The one place a company becomes a "buyer" a person can read.
 *
 * Both Buyer Intent and Next Action read from here, so the ranking, the fit
 * and the recommended contact cannot be derived two different ways on two
 * screens. Nothing in this module computes a score: it reads the latest
 * snapshot the scorer wrote.
 */

export interface BuyerEvidence {
  id: string;
  label: string;
  title: string;
  detail: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  occurredAt: Date;
  recency: string;
  freshness: Freshness;
  confidence: string;
  basis: EvidenceBasis;
  basisReason: string;
  isSample: boolean;
  family: "behavioural" | "firmographic";
}

export interface BuyerView {
  id: string;
  /** Position in the whole ranked list, from 1. */
  rank: number;
  name: string;
  domain: string | null;
  industry: string | null;
  companySize: string | null;
  region: string | null;
  isSample: boolean;
  score: number;
  band: IntentBand;
  confidence: string;
  whyNow: string[];
  scoredAt: Date | null;
  fit: IcpFit;
  evidence: BuyerEvidence[];
  breakdown: { label: string; points: number; reason: string }[];
  timeline: Indicator;
  readiness: Indicator;
  next: NextAction;
  checks: BriefCheck[];
  stage: BriefStage;
  /** A signal arrived after the waiting draft was written. */
  draftOutdated: boolean;
  contacts: { id: string; name: string; position: string | null; email: string | null }[];
  draft: {
    id: string;
    subject: string;
    body: string;
    status: string;
    insufficientEvidence: boolean;
    aiSource: string | null;
    summary: string | null;
  } | null;
  campaignId: string | null;
  /** The call the user last made on this buyer, if any. */
  judgment: Judgment3;
}

export interface BuyerList {
  buyers: BuyerView[];
  criteria: IcpCriteria;
  icpConfigured: boolean;
}

const CONFIDENCE_ORDER: Record<string, number> = { high: 2, medium: 1, low: 0 };

/**
 * Ranking is score first, then how sure we are, then ICP fit, then how recent
 * the newest evidence is. It is a sort over facts the screen shows; there is
 * no hidden weighting, and deal value plays no part.
 */
export function compareBuyers(a: BuyerView, b: BuyerView): number {
  return (
    b.score - a.score ||
    (CONFIDENCE_ORDER[b.confidence] ?? 0) - (CONFIDENCE_ORDER[a.confidence] ?? 0) ||
    (b.fit.score ?? -1) - (a.fit.score ?? -1) ||
    (b.evidence[0]?.occurredAt.getTime() ?? 0) - (a.evidence[0]?.occurredAt.getTime() ?? 0)
  );
}

export async function getRankedBuyers(orgId: string): Promise<BuyerList> {
  const [icp, accounts] = await Promise.all([
    db.icpProfile.findUnique({ where: { orgId } }),
    db.account.findMany({
      where: {
        orgId,
        buyingIntentScore: { not: null },
        // A won deal is a customer, not a buyer to pursue.
        opportunities: { none: { stage: "WON" } },
      },
      include: {
        prospects: { orderBy: { createdAt: "asc" } },
        buyingSignals: {
          where: { expired: false },
          orderBy: { occurredAt: "desc" },
          take: 12,
          include: { source: true },
        },
        intentScoreSnapshots: {
          orderBy: { createdAt: "desc" },
          take: 1,
          include: { components: true },
        },
        outreachDrafts: { orderBy: { createdAt: "desc" }, take: 1 },
        userFeedback: { orderBy: { createdAt: "desc" }, take: 1, select: { label: true } },
        campaignMemberships: { take: 1 },
      },
    }),
  ]);

  const criteria = icpCriteria(icp);
  const now = new Date();

  const buyers = accounts.map((a): BuyerView => {
    const score = a.buyingIntentScore ?? 0;
    const band = intentBand(score);
    const evidence = a.buyingSignals.map((s): BuyerEvidence => {
      const cls = classifyEvidence({
        signalType: s.signalType,
        sourceKind: s.source?.kind,
        sourceUrl: s.sourceUrl,
        accountIsSample: a.isSample,
      });
      return {
        id: s.id,
        label: SIGNAL_LABELS[s.signalType as SignalType] ?? s.signalType,
        title: s.title,
        detail: s.evidence,
        sourceName: s.source?.name ?? null,
        sourceUrl: s.sourceUrl,
        occurredAt: s.occurredAt,
        recency: recencyLabel(s.occurredAt, now),
        freshness: freshness(s.occurredAt, now),
        confidence: s.confidence,
        basis: cls.basis,
        basisReason: cls.reason,
        isSample: cls.isSample,
        family: signalFamily(s.signalType),
      };
    });
    const dated = a.buyingSignals.map((s) => ({
      signalType: s.signalType,
      occurredAt: s.occurredAt,
    }));
    const contacts = a.prospects.map((p) => ({
      id: p.id,
      name: p.name,
      position: p.position,
      email: p.email,
    }));
    const draft = a.outreachDrafts[0];
    const snapshot = a.intentScoreSnapshots[0];

    // "Why this buyer" in words, from the evidence behind the biggest score
    // components — not the scorer's own arithmetic, which is shown separately
    // under "How the score was built".
    const evidenceById = new Map(evidence.map((e) => [e.id, e]));
    const whyNow = (snapshot?.components ?? [])
      .filter((c) => c.points > 0 && c.signalId && evidenceById.has(c.signalId))
      .sort((x, y) => y.points - x.points)
      .slice(0, 3)
      .map((c) => {
        const e = evidenceById.get(c.signalId!)!;
        return `${e.label}, ${e.recency}${e.detail ? ` — ${e.detail}` : ""}`;
      });

    const fit = icpFit(a, criteria);
    const next = recommendNextAction({
      band,
      signals: dated,
      contacts,
      buyerTitles: criteria.buyerTitles,
      now,
    });
    const judgment = currentJudgment(a.userFeedback[0]?.label);
    const checks = checkBuyer({ evidence, contact: next.contact, fit: fit.label, now });
    const newestDetectedAt = a.buyingSignals.reduce<Date | null>(
      (max, s) => (!max || s.detectedAt > max ? s.detectedAt : max),
      null
    );
    const stage = briefStage({
      band,
      judgment,
      checks,
      draft: draft ?? null,
      newestDetectedAt,
    });

    return {
      id: a.id,
      rank: 0,
      name: a.name,
      domain: a.domain,
      industry: a.industry,
      companySize: a.companySize,
      region: a.region,
      isSample: a.isSample,
      score,
      band,
      confidence: a.buyingIntentConfidence ?? "low",
      whyNow,
      scoredAt: a.buyingIntentScoredAt,
      fit,
      evidence,
      breakdown: (snapshot?.components ?? [])
        .filter((c) => c.ruleKey !== "no_signals")
        .sort((x, y) => y.points - x.points)
        .map((c) => {
          // Plain words — "Proposal opened, 6 days ago" — not the scorer's
          // "base × recency" arithmetic, which stays in the stored snapshot.
          const e = c.signalId ? evidenceById.get(c.signalId) : undefined;
          return { label: c.label, points: c.points, reason: e ? `${e.label}, ${e.recency}` : c.label };
        }),
      timeline: timelineIndicator(dated, now),
      readiness: readinessIndicator(dated, now),
      next,
      checks,
      stage,
      draftOutdated: isDraftOutdated(draft ?? null, newestDetectedAt),
      contacts,
      draft: draft
        ? {
            id: draft.id,
            subject: draft.subject,
            body: draft.body,
            status: draft.status,
            insufficientEvidence: draft.insufficientEvidence,
            aiSource: draft.aiSource,
            summary: draft.accountSummary,
          }
        : null,
      campaignId: a.campaignMemberships[0]?.campaignId ?? draft?.campaignId ?? null,
      judgment,
    };
  });

  buyers.sort(compareBuyers);
  buyers.forEach((b, i) => (b.rank = i + 1));
  const icpConfigured =
    criteria.industries.length +
      criteria.regions.length +
      criteria.companySizes.length >
    0;
  return { buyers, criteria, icpConfigured };
}
