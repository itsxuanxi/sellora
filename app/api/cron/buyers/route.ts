import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { safeEqual } from "@/lib/security/crypto";
import { MONITOR_BATCH } from "@/lib/buyers/config";
import {
  anthropicKeyFor,
  buyersDueForMonitoring,
  rescoreAllBuyers,
  runBuyerAgent,
} from "@/lib/buyers/service";

/**
 * Scheduled buyer monitoring (Vercel Cron, see vercel.json).
 *
 *  1. Re-rank every buyer in the selected workspaces. Freshness and urgency
 *     decay with time, so yesterday's ranking is wrong today even if nothing
 *     new arrived. Pure arithmetic — no AI spend.
 *  2. Re-check a few buyers per workspace for new signals with the agent,
 *     oldest-checked first. Each run passes the workspace's own budget gate.
 *
 * Bounded: a fixed number of workspaces and agent runs per tick, and no new
 * run starts once the tick's time budget is spent. Fails closed without
 * CRON_SECRET, like the other workers.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const ORGS_PER_TICK = 10;
const AGENT_RUNS_PER_TICK = 6;
const TIME_BUDGET_MS = 220_000;

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  return safeEqual(token, secret);
}

export async function GET(req: Request) {
  if (!authorized(req)) {
    return NextResponse.json(
      { error: process.env.CRON_SECRET ? "Unauthorized." : "CRON_SECRET is not configured; the worker is disabled." },
      { status: process.env.CRON_SECRET ? 401 : 503 }
    );
  }

  const started = Date.now();
  const candidates = await db.organization.findMany({
    where: { isSample: false, settings: { agentMonitoring: true }, accounts: { some: {} } },
    select: { id: true },
    take: 500,
  });

  // Fairness: the workspaces whose last scheduled run is oldest go first.
  const lastRuns = await db.agentRun.groupBy({
    by: ["orgId"],
    where: { trigger: "schedule", orgId: { in: candidates.map((c) => c.id) } },
    _max: { startedAt: true },
  });
  const last = new Map(lastRuns.map((r) => [r.orgId, r._max.startedAt?.getTime() ?? 0]));
  const orgs = candidates
    .sort((a, b) => (last.get(a.id) ?? 0) - (last.get(b.id) ?? 0))
    .slice(0, ORGS_PER_TICK);

  const report = { orgs: orgs.length, rescored: 0, runs: 0, skipped: [] as string[], errors: 0 };
  let runsLeft = AGENT_RUNS_PER_TICK;

  for (const org of orgs) {
    try {
      report.rescored += await rescoreAllBuyers(org.id);
    } catch (err) {
      report.errors += 1;
      console.error("[cron/buyers] rescore failed", org.id, err instanceof Error ? err.message : err);
    }

    if (runsLeft <= 0 || Date.now() - started > TIME_BUDGET_MS) continue;
    if (!(await anthropicKeyFor(org.id))) {
      report.skipped.push(`${org.id}:no_key`);
      continue;
    }

    const due = await buyersDueForMonitoring(org.id, Math.min(MONITOR_BATCH, runsLeft));
    for (const buyer of due) {
      if (runsLeft <= 0 || Date.now() - started > TIME_BUDGET_MS) break;
      const out = await runBuyerAgent({
        orgId: org.id,
        kind: "monitor",
        trigger: "schedule",
        accountId: buyer.id,
        requestedBy: "schedule",
      });
      runsLeft -= 1;
      if (out.ok) report.runs += 1;
      else {
        report.skipped.push(`${org.id}:${out.message.slice(0, 60)}`);
        // Budget exhausted for this workspace: move on to the next one.
        if (/budget/i.test(out.message)) break;
      }
    }
  }

  console.info("[cron/buyers]", JSON.stringify({ ...report, ms: Date.now() - started }));
  return NextResponse.json(report);
}
