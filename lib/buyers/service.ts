import "server-only";
import { db } from "@/lib/db";
import { scoreAccount } from "@/lib/agent-ai";
import { decryptSecret, isEncryptionConfigured, redact } from "@/lib/security/crypto";
import { canContinue, canStartRun, monthStart } from "@/lib/buyers/budget";
import { DEFAULT_MODEL, MONITOR_INTERVAL_DAYS, RUN_LIMITS, type RunKind } from "@/lib/buyers/config";
import { chooseNextAction } from "@/lib/buyers/next-action";
import { computeBuyerScore, type FitAssessment } from "@/lib/buyers/score";
import { createClaudeClient, type ClaudeClient } from "@/lib/buyers/agent/claude";
import { newRunEvidence, runAgentLoop, type StepRecord } from "@/lib/buyers/agent/loop";
import { accountPrompt, discoverPrompt, systemPrompt } from "@/lib/buyers/agent/prompts";
import { toolDefinitions, toolHandlers, type ToolContext } from "@/lib/buyers/agent/tools";
import { createPrismaBuyerStore } from "@/lib/buyers/store";
import type { Confidence } from "@/lib/intent/scoring";

/**
 * Orchestration for the Buyer Intelligence Agent: who may run, what it costs,
 * what it changed, and the re-ranking that follows.
 */

const SUPPRESSING_EXCLUSIONS = ["do_not_contact", "unsubscribed", "explicit_rejection"];
const STALE_RUN_MS = 15 * 60_000;
const DORMANT_DAYS = 30;
const DAY = 86_400_000;

// ── Keys & budget ──────────────────────────────────────────────────────────

export async function anthropicKeyFor(orgId: string): Promise<string | null> {
  const settings = await db.settings.findUnique({ where: { orgId }, select: { anthropicApiKey: true } });
  if (settings?.anthropicApiKey && isEncryptionConfigured()) {
    try {
      return decryptSecret(settings.anthropicApiKey);
    } catch (err) {
      console.error("[buyers] stored Claude key could not be decrypted", redact(err));
    }
  }
  return process.env.ANTHROPIC_API_KEY ?? null;
}

export async function budgetState(orgId: string, now = new Date()) {
  const [settings, agg] = await Promise.all([
    db.settings.findUnique({ where: { orgId }, select: { aiMonthlyBudgetCents: true } }),
    db.agentRun.aggregate({
      where: { orgId, startedAt: { gte: monthStart(now) } },
      _sum: { costMicros: true },
    }),
  ]);
  const budgetCents = settings?.aiMonthlyBudgetCents ?? 2000;
  const spentMicros = agg._sum.costMicros ?? 0;
  return { budgetCents, spentMicros, decision: canStartRun(spentMicros, budgetCents) };
}

/** Runs cut off by a serverless timeout would otherwise say RUNNING forever. */
export async function reapStaleRuns(orgId: string) {
  await db.agentRun.updateMany({
    where: { orgId, status: "RUNNING", startedAt: { lt: new Date(Date.now() - STALE_RUN_MS) } },
    data: { status: "FAILED", error: "Run did not finish (timed out).", finishedAt: new Date() },
  });
}

// ── Running the agent ──────────────────────────────────────────────────────

export interface RunRequest {
  orgId: string;
  kind: RunKind;
  trigger: "manual" | "schedule";
  accountId?: string;
  focus?: string | null;
  requestedBy: string;
  /** Tests inject a scripted client. */
  client?: ClaudeClient;
  now?: Date;
}

export type RunOutcome =
  | { ok: true; runId: string; status: string; summary: string | null }
  | { ok: false; message: string; runId?: string };

export async function runBuyerAgent(req: RunRequest): Promise<RunOutcome> {
  const now = req.now ?? new Date();
  const org = await db.organization.findUnique({
    where: { id: req.orgId },
    select: { id: true, name: true, isSample: true, icpProfile: { select: { offering: true } } },
  });
  if (!org) return { ok: false, message: "Workspace not found." };

  // The demo workspace never spends real money or touches the live web.
  if (org.isSample) {
    return { ok: false, message: "The agent does not run in the demo workspace. Its buyers and signals are sample data." };
  }

  let account: Awaited<ReturnType<typeof db.account.findFirst>> = null;
  if (req.kind !== "discover") {
    if (!req.accountId) return { ok: false, message: "Choose a buyer to research." };
    account = await db.account.findFirst({ where: { id: req.accountId, orgId: req.orgId } });
    if (!account) return { ok: false, message: "Buyer not found." };
  }

  const apiKey = req.client ? "injected" : await anthropicKeyFor(req.orgId);
  if (!apiKey) {
    return {
      ok: false,
      message: "Add a Claude API key in Settings → API Keys (or set ANTHROPIC_API_KEY) to run the agent. Selryn does not invent buyers without one.",
    };
  }

  await reapStaleRuns(req.orgId);
  const inFlight = await db.agentRun.findFirst({
    where: { orgId: req.orgId, status: "RUNNING", kind: req.kind, accountId: req.accountId ?? null },
    select: { id: true },
  });
  if (inFlight) return { ok: false, message: "That run is already in progress.", runId: inFlight.id };

  const budget = await budgetState(req.orgId, now);
  if (!budget.decision.ok) return { ok: false, message: budget.decision.message };

  const model = process.env.ANTHROPIC_MODEL || DEFAULT_MODEL;
  const limits = RUN_LIMITS[req.kind];
  const goal =
    req.kind === "discover"
      ? `Discover up to ${limits.maxBuyers} new buyers${req.focus ? ` — ${req.focus}` : ""}`
      : `${req.kind === "research" ? "Research" : req.kind === "monitor" ? "Monitor" : "Recovery check"}: ${account!.name}`;

  const run = await db.agentRun.create({
    data: {
      orgId: req.orgId,
      kind: req.kind,
      trigger: req.trigger,
      goal,
      accountId: req.accountId ?? null,
      model,
      requestedBy: req.requestedBy,
    },
  });

  let stepIndex = 0;
  const onStep = async (step: StepRecord) => {
    stepIndex += 1;
    await db.agentStep.create({
      data: {
        runId: run.id,
        index: stepIndex,
        kind: step.kind,
        name: step.name,
        input: step.input === undefined ? null : JSON.stringify(redact(step.input)).slice(0, 4000),
        output: step.output === undefined ? null : JSON.stringify(redact(step.output)).slice(0, 4000),
        ok: step.ok,
      },
    });
  };

  const evidence = newRunEvidence();
  const ctx: ToolContext = {
    store: createPrismaBuyerStore(req.orgId, run.id),
    evidence,
    now,
    mode: req.kind === "discover" ? "discover" : "account",
    targetAccountId: req.accountId,
    maxBuyers: limits.maxBuyers,
    counters: { buyersFound: 0, signalsFound: 0, verified: 0, downgraded: 0 },
    touched: new Set(),
  };

  let prompt: string;
  if (req.kind === "discover") {
    prompt = discoverPrompt({ maxBuyers: limits.maxBuyers, focus: req.focus });
  } else {
    const existing = await db.buyingSignal.findMany({
      where: { orgId: req.orgId, accountId: account!.id },
      orderBy: { occurredAt: "desc" },
      take: 12,
      select: { title: true, occurredAt: true },
    });
    const since = req.kind === "recover" ? (await contactHistory(req.orgId, account!.id)).lastContactedAt : account!.lastMonitoredAt;
    prompt = accountPrompt({ kind: req.kind, account: account!, since, existingSignals: existing });
  }

  const client = req.client ?? createClaudeClient({ apiKey });
  let result;
  try {
    result = await runAgentLoop({
      client,
      model,
      system: systemPrompt({ name: org.name, offering: org.icpProfile?.offering ?? null }, now),
      prompt,
      tools: toolDefinitions(ctx.mode),
      handlers: toolHandlers(ctx),
      webSearch: { maxUses: limits.maxSearches },
      limits: { maxTurns: limits.maxTurns, maxOutputTokens: limits.maxOutputTokens, maxSearches: limits.maxSearches },
      canContinue: (runCost) => canContinue(budget.spentMicros, runCost, budget.budgetCents),
      onStep,
      evidence,
    });
  } catch (err) {
    console.error("[buyers] agent run crashed", redact(err));
    result = {
      status: "FAILED" as const,
      summary: null,
      error: err instanceof Error ? err.message.slice(0, 500) : "Unknown error",
      turns: 0,
      inputTokens: 0,
      outputTokens: 0,
      searches: 0,
      costMicros: 0,
    };
  }

  // Re-rank everything the run touched, even on partial runs: evidence
  // already stored is real and should count.
  for (const id of ctx.touched) {
    try {
      await rescoreBuyer(req.orgId, id, now);
    } catch (err) {
      console.error("[buyers] rescore failed", id, redact(err));
    }
  }
  if (account) {
    await db.account.update({ where: { id: account.id, orgId: req.orgId }, data: { lastMonitoredAt: now, researchedAt: now } });
  }

  await db.agentRun.update({
    where: { id: run.id, orgId: req.orgId },
    data: {
      status: result.status,
      summary: result.summary,
      error: result.error,
      turns: result.turns,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      searches: result.searches,
      costMicros: result.costMicros,
      buyersFound: ctx.counters.buyersFound,
      signalsFound: ctx.counters.signalsFound,
      verified: ctx.counters.verified,
      downgraded: ctx.counters.downgraded,
      finishedAt: new Date(),
    },
  });

  console.info(
    `[buyers] run ${run.id} ${req.kind} ${result.status} turns=${result.turns} searches=${result.searches} cost=${result.costMicros}µ$ buyers=${ctx.counters.buyersFound} signals=${ctx.counters.signalsFound}`
  );

  return { ok: true, runId: run.id, status: result.status, summary: result.summary };
}

// ── Scoring ────────────────────────────────────────────────────────────────

export async function activeMultipliers(orgId: string) {
  const profile = await db.scoringProfile.findFirst({
    where: { orgId, status: "active" },
    orderBy: { version: "desc" },
    select: { version: true, multipliers: true },
  });
  if (!profile) return { version: null as number | null, multipliers: {} as Record<string, number> };
  try {
    return { version: profile.version, multipliers: JSON.parse(profile.multipliers) as Record<string, number> };
  } catch {
    return { version: profile.version, multipliers: {} };
  }
}

/** Outbound and reply history for one buyer, from every place Selryn records it. */
export async function contactHistory(orgId: string, accountId: string) {
  const [emails, drafts, events] = await Promise.all([
    db.email.findMany({
      where: { orgId, prospect: { accountId }, sentAt: { not: null } },
      select: { sentAt: true, repliedAt: true },
      orderBy: { sentAt: "desc" },
      take: 20,
    }),
    db.buyerDraft.findMany({
      where: { orgId, accountId, sentAt: { not: null } },
      select: { sentAt: true },
      orderBy: { sentAt: "desc" },
      take: 5,
    }),
    db.revenueEvent.findMany({
      where: { orgId, accountId },
      select: { actorType: true, eventType: true, occurredAt: true },
      orderBy: { occurredAt: "desc" },
      take: 50,
    }),
  ]);
  const sentTimes = [
    ...emails.map((e) => e.sentAt!),
    ...drafts.map((d) => d.sentAt!),
    ...events.filter((e) => e.actorType === "seller" && e.eventType.startsWith("email.")).map((e) => e.occurredAt),
  ];
  const lastContactedAt = sentTimes.length ? new Date(Math.max(...sentTimes.map((d) => d.getTime()))) : null;
  const buyerTimes = [
    ...emails.filter((e) => e.repliedAt).map((e) => e.repliedAt!),
    ...events.filter((e) => e.actorType === "buyer" || e.eventType.startsWith("meeting.")).map((e) => e.occurredAt),
  ];
  const lastBuyerActivity = buyerTimes.length ? new Date(Math.max(...buyerTimes.map((d) => d.getTime()))) : null;
  return {
    lastContactedAt,
    everEngaged: buyerTimes.length > 0,
    repliedSinceContact: Boolean(lastContactedAt && lastBuyerActivity && lastBuyerActivity > lastContactedAt),
    lastActivityAt:
      [lastContactedAt, lastBuyerActivity].filter(Boolean).sort((a, b) => b!.getTime() - a!.getTime())[0] ?? null,
  };
}

export function parseFitAssessment(json: string | null): (FitAssessment & { gaps: string[]; citationUrls: string[] }) | null {
  if (!json) return null;
  try {
    const v = JSON.parse(json);
    return {
      adjustment: Number(v.adjustment) || 0,
      reasons: Array.isArray(v.reasons) ? v.reasons.map(String) : [],
      gaps: Array.isArray(v.gaps) ? v.gaps.map(String) : [],
      citations: Number(v.citations) || 0,
      citationUrls: Array.isArray(v.citationUrls) ? v.citationUrls.map(String) : [],
    };
  } catch {
    return null;
  }
}

export async function rescoreBuyer(orgId: string, accountId: string, now = new Date()) {
  const account = await db.account.findFirst({
    where: { id: accountId, orgId },
    include: {
      prospects: { select: { email: true } },
      opportunities: { select: { id: true, stage: true } },
    },
  });
  if (!account) throw new Error("Buyer not found");

  const [icp, signals, profile, history, exclusions] = await Promise.all([
    db.icpProfile.findUnique({ where: { orgId } }),
    db.buyingSignal.findMany({ where: { orgId, accountId }, orderBy: { occurredAt: "desc" } }),
    activeMultipliers(orgId),
    contactHistory(orgId, accountId),
    db.recoveryExclusion.count({
      where: {
        orgId,
        opportunityId: { in: account.opportunities.map((o) => o.id) },
        reason: { in: SUPPRESSING_EXCLUSIONS },
      },
    }),
  ]);

  const fit = scoreAccount(account, icp, { sent: 0, opened: 0, replied: 0, meetings: 0 });
  const assessment = parseFitAssessment(account.fitAssessment);

  const score = computeBuyerScore({
    baseFit: fit.fitScore,
    hasIcp: Boolean(icp?.completed || icp?.industries),
    fitAssessment: assessment,
    signals: signals.map((s) => ({
      id: s.id,
      signalType: s.signalType,
      title: s.title,
      occurredAt: s.occurredAt,
      confidence: s.confidence as Confidence,
      expired: s.expired || (s.expiresAt ? s.expiresAt < now : false),
      evidenceKind: s.evidenceKind,
      relevance: s.relevance,
    })),
    multipliers: profile.multipliers,
    now,
  });

  const fitComponent = score.components.find((c) => c.dimension === "fit")!;
  const openDeal = account.opportunities.some((o) => !["WON"].includes(o.stage));
  const dormantEngaged =
    history.everEngaged &&
    openDeal &&
    Boolean(history.lastActivityAt && now.getTime() - history.lastActivityAt.getTime() > DORMANT_DAYS * DAY);
  const newSignalSinceContact = Boolean(
    history.lastContactedAt &&
      signals.some((s) => s.evidenceKind !== "inferred" && !s.expired && s.occurredAt > history.lastContactedAt!)
  );

  const next = chooseNextAction({
    score,
    fitPct: (fitComponent.points / fitComponent.maxPoints) * 100,
    discoveryStatus: account.discoveryStatus,
    suppressed: exclusions > 0,
    lastContactedAt: history.lastContactedAt,
    repliedSinceContact: history.repliedSinceContact,
    dormantEngaged,
    newSignalSinceContact,
    hasContact: account.prospects.some((p) => Boolean(p.email)),
    buyerTitles: icp?.buyerTitles ?? null,
    now,
  });

  const whyNow = [...score.whyNow, ...(score.cappedBecause ? [score.cappedBecause] : [])];

  const snapshot = await db.buyerScoreSnapshot.create({
    data: {
      orgId,
      accountId,
      score: score.score,
      confidence: score.confidence,
      whyNow: whyNow.join("\n"),
      nextAction: next.action,
      nextActionReason: next.reason,
      version: score.version,
      profileVersion: profile.version,
      components: {
        create: score.components.map((c) => ({
          dimension: c.dimension,
          points: c.points,
          maxPoints: c.maxPoints,
          reason: c.reason,
          signalId: c.signalId ?? null,
        })),
      },
    },
  });

  await db.account.update({
    where: { id: accountId, orgId },
    data: {
      buyerScore: score.score,
      buyerScoreConfidence: score.confidence,
      buyerWhyNow: whyNow.join("\n"),
      nextAction: next.action,
      nextActionReason: next.reason,
      buyerScoredAt: now,
      fitScore: fit.fitScore,
      scoreRationale: fit.rationale,
      scoredAt: now,
    },
  });

  return snapshot;
}

export async function rescoreAllBuyers(orgId: string, now = new Date()) {
  const ids = await db.account.findMany({
    where: { orgId, NOT: { discoveryStatus: "dismissed" } },
    select: { id: true },
  });
  let done = 0;
  for (const { id } of ids) {
    await rescoreBuyer(orgId, id, now);
    done += 1;
  }
  return done;
}

/** Buyers due a monitoring pass: accepted or user-added, not seen recently. */
export async function buyersDueForMonitoring(orgId: string, limit: number, now = new Date()) {
  const cutoff = new Date(now.getTime() - MONITOR_INTERVAL_DAYS * DAY);
  return db.account.findMany({
    where: {
      orgId,
      isSample: false,
      OR: [{ discoveryStatus: null }, { discoveryStatus: "accepted" }],
      AND: [{ OR: [{ lastMonitoredAt: null }, { lastMonitoredAt: { lt: cutoff } }] }],
    },
    orderBy: [{ buyerScore: { sort: "desc", nulls: "last" } }],
    take: limit,
    select: { id: true, name: true },
  });
}
