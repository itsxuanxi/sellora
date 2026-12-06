import "server-only";
import { db } from "@/lib/db";
import { decisiveLabel, proposeMultipliers, type LabelledBuyer } from "@/lib/buyers/learning";
import { activeMultipliers, rescoreAllBuyers } from "@/lib/buyers/service";

/**
 * Feedback → proposed scoring profile → a person applies it → buyers re-rank.
 * Nothing in this file changes how buyers are scored until `applyProfile`.
 */

export async function labelledBuyers(orgId: string): Promise<LabelledBuyer[]> {
  const feedback = await db.userFeedback.findMany({
    where: { orgId },
    select: { accountId: true, label: true, createdAt: true },
  });
  const byAccount = new Map<string, { labels: string[]; latest: Date }>();
  for (const f of feedback) {
    const e = byAccount.get(f.accountId) ?? { labels: [], latest: f.createdAt };
    e.labels.push(f.label);
    if (f.createdAt > e.latest) e.latest = f.createdAt;
    byAccount.set(f.accountId, e);
  }
  if (byAccount.size === 0) return [];

  const signals = await db.buyingSignal.findMany({
    where: { orgId, accountId: { in: [...byAccount.keys()] } },
    select: { accountId: true, signalType: true, detectedAt: true },
  });

  const out: LabelledBuyer[] = [];
  for (const [accountId, e] of byAccount) {
    const label = decisiveLabel(e.labels);
    if (!label) continue;
    // Only signals known when the judgment was made can have informed it.
    const types = signals.filter((s) => s.accountId === accountId && s.detectedAt <= e.latest).map((s) => s.signalType);
    out.push({ accountId, label, signalTypes: types });
  }
  return out;
}

export async function proposeProfile(orgId: string) {
  const [buyers, current] = await Promise.all([labelledBuyers(orgId), activeMultipliers(orgId)]);
  const proposal = proposeMultipliers(buyers, current.multipliers);
  if (proposal.changes.length === 0) {
    return { created: false as const, basedOnFeedback: proposal.basedOnFeedback };
  }
  const last = await db.scoringProfile.findFirst({ where: { orgId }, orderBy: { version: "desc" }, select: { version: true } });
  // One open proposal at a time: a newer one supersedes an undecided older one.
  await db.scoringProfile.updateMany({ where: { orgId, status: "proposed" }, data: { status: "retired" } });
  const profile = await db.scoringProfile.create({
    data: {
      orgId,
      version: (last?.version ?? 0) + 1,
      status: "proposed",
      multipliers: JSON.stringify(proposal.multipliers),
      rationale: JSON.stringify(proposal.changes),
      basedOnFeedback: proposal.basedOnFeedback,
    },
  });
  return { created: true as const, profile, basedOnFeedback: proposal.basedOnFeedback };
}

export async function applyProfile(orgId: string, profileId: string, userId: string) {
  const profile = await db.scoringProfile.findFirst({ where: { id: profileId, orgId, status: "proposed" } });
  if (!profile) throw new Error("Only an open proposal can be applied.");
  await db.$transaction([
    db.scoringProfile.updateMany({ where: { orgId, status: "active" }, data: { status: "retired" } }),
    db.scoringProfile.update({
      where: { id: profile.id, orgId },
      data: { status: "active", decidedBy: userId, decidedAt: new Date() },
    }),
  ]);
  await rescoreAllBuyers(orgId);
  return profile;
}

export async function rejectProfile(orgId: string, profileId: string, userId: string) {
  const { count } = await db.scoringProfile.updateMany({
    where: { id: profileId, orgId, status: "proposed" },
    data: { status: "rejected", decidedBy: userId, decidedAt: new Date() },
  });
  if (count === 0) throw new Error("Proposal not found or already decided.");
}

/** Back to default weights. The retired profile stays for the record. */
export async function revertToDefaults(orgId: string) {
  await db.scoringProfile.updateMany({ where: { orgId, status: "active" }, data: { status: "retired" } });
  await rescoreAllBuyers(orgId);
}
