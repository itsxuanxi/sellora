import "server-only";
import { db } from "@/lib/db";
import { getRecoveryCandidates } from "@/lib/recovery/queries";
import { budgetState, reapStaleRuns } from "@/lib/buyers/service";
import { monthStart } from "@/lib/buyers/budget";

/**
 * Read models for the Buyers dashboard and buyer detail. Every figure here
 * is counted from rows that exist. Nothing is estimated or extrapolated; an
 * empty workspace reports zeros.
 */

const signalSelect = {
  id: true,
  signalType: true,
  title: true,
  occurredAt: true,
  detectedAt: true,
  evidenceKind: true,
  sourceUrl: true,
  confidence: true,
} as const;

export async function getBuyersDashboard(orgId: string, now = new Date()) {
  await reapStaleRuns(orgId);
  const since = monthStart(now);

  const [priority, candidates, signals, runs, budget, recovery, perf, pendingDrafts, profileProposal, counts] =
    await Promise.all([
      db.account.findMany({
        where: {
          orgId,
          buyerScore: { not: null },
          OR: [{ discoveryStatus: null }, { discoveryStatus: "accepted" }],
          NOT: { nextAction: "disqualify" },
        },
        orderBy: [{ buyerScore: "desc" }, { buyerScoredAt: "desc" }],
        take: 8,
        select: {
          id: true,
          name: true,
          domain: true,
          industry: true,
          isSample: true,
          buyerScore: true,
          buyerScoreConfidence: true,
          buyerWhyNow: true,
          nextAction: true,
          nextActionReason: true,
          buyerScoredAt: true,
          buyingSignals: { where: { expired: false }, orderBy: { occurredAt: "desc" }, take: 2, select: signalSelect },
        },
      }),
      db.account.findMany({
        where: { orgId, discoveryStatus: "candidate" },
        orderBy: [{ buyerScore: { sort: "desc", nulls: "last" } }, { discoveredAt: "desc" }],
        take: 6,
        select: {
          id: true,
          name: true,
          domain: true,
          industry: true,
          region: true,
          buyerScore: true,
          buyerScoreConfidence: true,
          buyerWhyNow: true,
          discoveredAt: true,
          _count: { select: { buyingSignals: true } },
          buyingSignals: { orderBy: { occurredAt: "desc" }, take: 1, select: signalSelect },
        },
      }),
      db.buyingSignal.findMany({
        where: { orgId, expired: false, account: { NOT: { discoveryStatus: "dismissed" } } },
        orderBy: { detectedAt: "desc" },
        take: 8,
        select: { ...signalSelect, account: { select: { id: true, name: true } } },
      }),
      db.agentRun.findMany({
        where: { orgId },
        orderBy: { startedAt: "desc" },
        take: 5,
        select: {
          id: true,
          kind: true,
          trigger: true,
          status: true,
          goal: true,
          startedAt: true,
          finishedAt: true,
          buyersFound: true,
          signalsFound: true,
          verified: true,
          downgraded: true,
          costMicros: true,
        },
      }),
      budgetState(orgId, now),
      getRecoveryCandidates(orgId, now),
      Promise.all([
        db.account.count({ where: { orgId, discoveredAt: { gte: since } } }),
        db.account.count({ where: { orgId, discoveryStatus: "accepted" } }),
        db.account.count({ where: { orgId, discoveryStatus: "dismissed" } }),
        db.buyerDraft.count({ where: { orgId, status: "SENT", sentAt: { gte: since } } }),
        db.userFeedback.count({ where: { orgId, label: "meeting_booked", createdAt: { gte: since } } }),
        db.userFeedback.count({ where: { orgId, label: "won", createdAt: { gte: since } } }),
        db.buyingSignal.count({ where: { orgId, evidenceKind: "verified", detectedAt: { gte: since } } }),
      ]),
      db.buyerDraft.count({ where: { orgId, status: "DRAFT" } }),
      db.scoringProfile.findFirst({ where: { orgId, status: "proposed" }, select: { id: true, version: true } }),
      db.account.count({ where: { orgId } }),
    ]);

  const [discoveredThisMonth, accepted, dismissed, sentThisMonth, meetingsThisMonth, wonThisMonth, verifiedThisMonth] = perf;

  return {
    priority,
    candidates,
    signals,
    runs,
    budget,
    recovery: { items: recovery.items.slice(0, 4), total: recovery.items.length, considered: recovery.considered },
    performance: {
      discoveredThisMonth,
      verifiedThisMonth,
      accepted,
      dismissed,
      acceptanceRate: accepted + dismissed > 0 ? Math.round((accepted / (accepted + dismissed)) * 100) : null,
      sentThisMonth,
      meetingsThisMonth,
      wonThisMonth,
    },
    pendingDrafts,
    profileProposal,
    totalBuyers: counts,
  };
}

export async function getBuyerDetail(orgId: string, accountId: string) {
  const account = await db.account.findFirst({
    where: { id: accountId, orgId },
    include: {
      prospects: { select: { id: true, name: true, email: true, position: true, stage: true } },
      opportunities: { select: { id: true, name: true, stage: true, lastInteractionAt: true } },
    },
  });
  if (!account) return null;

  const [signals, snapshots, drafts, runs, feedback, icp] = await Promise.all([
    db.buyingSignal.findMany({
      where: { orgId, accountId },
      orderBy: [{ expired: "asc" }, { occurredAt: "desc" }],
      include: { source: { select: { name: true, kind: true } } },
    }),
    db.buyerScoreSnapshot.findMany({
      where: { orgId, accountId },
      orderBy: { createdAt: "desc" },
      take: 6,
      include: { components: true },
    }),
    db.buyerDraft.findMany({ where: { orgId, accountId }, orderBy: { createdAt: "desc" }, take: 5 }),
    db.agentRun.findMany({
      where: { orgId, accountId },
      orderBy: { startedAt: "desc" },
      take: 5,
      select: { id: true, kind: true, status: true, goal: true, startedAt: true, summary: true, signalsFound: true, verified: true, downgraded: true },
    }),
    db.userFeedback.findMany({ where: { orgId, accountId }, orderBy: { createdAt: "desc" }, take: 10 }),
    db.icpProfile.findUnique({ where: { orgId }, select: { buyerTitles: true, completed: true } }),
  ]);

  return { account, signals, snapshots, drafts, runs, feedback, icp };
}

export async function getAgentActivity(orgId: string) {
  await reapStaleRuns(orgId);
  const [runs, budget, proposals, active] = await Promise.all([
    db.agentRun.findMany({
      where: { orgId },
      orderBy: { startedAt: "desc" },
      take: 25,
      include: { steps: { orderBy: { index: "asc" }, take: 60 } },
    }),
    budgetState(orgId),
    db.scoringProfile.findMany({ where: { orgId, status: "proposed" }, orderBy: { version: "desc" }, take: 1 }),
    db.scoringProfile.findFirst({ where: { orgId, status: "active" }, orderBy: { version: "desc" } }),
  ]);
  return { runs, budget, proposal: proposals[0] ?? null, active };
}
