import Link from "next/link";
import { format, formatDistanceToNow } from "date-fns";
import { ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import {
  ActionControls,
  AgentStatusBadge,
} from "@/components/agent/action-controls";
import { Badge } from "@/components/ui/badge";
import { LearningControls } from "@/components/buyers/controls";
import { SectionLabel } from "@/components/buyers/primitives";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatMicros } from "@/lib/buyers/budget";
import { getAgentActivity } from "@/lib/buyers/queries";
import { SIGNAL_LABELS, type SignalType } from "@/lib/intent/config";

export const metadata = { title: "Agent" };

const RUN_STATUS: Record<string, string> = {
  RUNNING: "Running",
  DONE: "Done",
  FAILED: "Failed",
  STOPPED_BUDGET: "Stopped at budget",
  STOPPED_LIMIT: "Stopped at step limit",
  SKIPPED: "Skipped",
};

function stepLine(step: { kind: string; name: string; input: string | null; output: string | null }): string {
  const parse = (v: string | null) => {
    if (!v) return null;
    try {
      return JSON.parse(v);
    } catch {
      return v;
    }
  };
  const input = parse(step.input) as Record<string, unknown> | null;
  const output = parse(step.output);
  if (step.kind === "search" && step.name === "web_search") return `Searched: “${String(input?.query ?? "")}”`;
  if (step.kind === "search" && step.name === "results") return `${Array.isArray(output) ? output.length : 0} results returned`;
  if (step.kind === "search") return `Search error: ${JSON.stringify(output)}`;
  if (step.kind === "tool") {
    const out = typeof output === "string" ? output : JSON.stringify(output);
    if (step.name === "record_signal") return `Recorded signal “${String(input?.title ?? "")}” → ${out.slice(0, 160)}`;
    if (step.name === "record_buyer") return `Proposed ${String(input?.name ?? "a buyer")} → ${out.slice(0, 160)}`;
    return `${step.name.replace(/_/g, " ")} → ${out.slice(0, 140)}`;
  }
  return `${step.name.replace(/_/g, " ")}${output ? `: ${JSON.stringify(output).slice(0, 160)}` : ""}`;
}

const AUTONOMY_LABEL: Record<string, string> = {
  suggest: "Suggest only",
  approve: "Approval required",
  autopilot: "Autopilot",
};

function ActionRow({
  action,
}: {
  action: {
    id: string;
    type: string;
    status: string;
    title: string;
    detail: string | null;
    error: string | null;
    createdAt: Date;
    executedAt: Date | null;
    decidedBy: string | null;
    requestedBy: string | null;
    account: { id: string; name: string } | null;
  };
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border/60 bg-card px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{action.title}</span>
          {action.account && (
            <Link
              href={`/accounts/${action.account.id}`}
              className="text-xs text-muted-foreground underline-offset-2 hover:underline"
            >
              {action.account.name}
            </Link>
          )}
        </div>
        <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
          <span>
            {action.requestedBy === "agent" ? "Initiated by agent" : "Requested by you"} ·{" "}
            {formatDistanceToNow(action.createdAt, { addSuffix: true })}
          </span>
          {action.executedAt && (
            <span>Executed {format(action.executedAt, "MMM d, HH:mm")}</span>
          )}
          {action.detail && <span className="w-full sm:w-auto">{action.detail}</span>}
        </div>
        {action.error && (
          <p className="mt-1 text-xs text-rose-600">Error: {action.error}</p>
        )}
      </div>
      <AgentStatusBadge status={action.status} />
      <ActionControls id={action.id} status={action.status} type={action.type} />
    </div>
  );
}

export default async function AgentPage() {
  const session = await requireSession();
  const [activity, icp, queue, history] = await Promise.all([
    getAgentActivity(session.orgId),
    db.icpProfile.findUnique({ where: { orgId: session.orgId } }),
    db.agentAction.findMany({
      where: {
        orgId: session.orgId,
        status: { in: ["PENDING_APPROVAL", "SUGGESTED", "RUNNING", "FAILED"] },
      },
      orderBy: { createdAt: "asc" },
      include: { account: { select: { id: true, name: true } } },
    }),
    db.agentAction.findMany({
      where: { orgId: session.orgId, status: { in: ["DONE", "CANCELED", "UNDONE"] } },
      orderBy: { updatedAt: "desc" },
      take: 30,
      include: { account: { select: { id: true, name: true } } },
    }),
  ]);

  const autonomy = icp?.autonomy ?? "approve";

  return (
    <>
      <PageHeader
        title="Agent"
        description="Every run, every search, every claim it recorded and how each was checked — plus what it cost and what it has learned."
      >
        <Link
          href="/icp"
          className="flex items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium transition-colors hover:bg-muted"
        >
          <ShieldCheck className="size-3.5 text-primary" />
          Mode: {AUTONOMY_LABEL[autonomy]}
        </Link>
      </PageHeader>

      <section className="mb-10 grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-border/70 bg-card p-5">
          <SectionLabel>AI budget this month</SectionLabel>
          <div className="text-2xl font-semibold tabular-nums">
            {formatMicros(activity.budget.spentMicros)}
            <span className="text-sm font-normal text-muted-foreground"> of ${(activity.budget.budgetCents / 100).toFixed(2)}</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="meter" aria-label="Budget used" aria-valuemin={0} aria-valuemax={activity.budget.budgetCents * 10_000} aria-valuenow={activity.budget.spentMicros}>
            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, activity.budget.budgetCents ? (activity.budget.spentMicros / (activity.budget.budgetCents * 10_000)) * 100 : 0)}%` }} />
          </div>
          <p className="mt-2 text-[12px] text-muted-foreground">
            Runs stop before exceeding it. <Link href="/settings?tab=api-keys" className="text-primary hover:underline">Change budget</Link>
          </p>
        </div>
        <div className="rounded-2xl border border-border/70 bg-card p-5">
          <SectionLabel>Learning from your feedback</SectionLabel>
          {activity.proposal ? (
            <>
              <p className="text-sm">Proposal v{activity.proposal.version}, from {activity.proposal.basedOnFeedback} labelled buyers:</p>
              <ul className="mt-2 space-y-1 text-[13px] text-muted-foreground">
                {(JSON.parse(activity.proposal.rationale) as { signalType: string; from: number; to: number; because: string }[]).map((c) => (
                  <li key={c.signalType}>
                    <span className="text-foreground">{SIGNAL_LABELS[c.signalType as SignalType] ?? c.signalType}</span> ×{c.from.toFixed(2)} → ×{c.to.toFixed(2)} — {c.because}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              {activity.active
                ? `Using learned weights v${activity.active.version}. `
                : "Using default weights. "}
              Feedback on buyers turns into a proposal you review here; nothing changes until you apply it.
            </p>
          )}
          <div className="mt-3">
            <LearningControls proposalId={activity.proposal?.id ?? null} hasActive={Boolean(activity.active)} />
          </div>
        </div>
      </section>

      <section className="mb-10">
        <SectionLabel>Agent runs</SectionLabel>
        {activity.runs.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No runs yet. Start one from the <Link href="/buyers" className="text-primary hover:underline">AI Buyer Agent</Link>.
          </p>
        ) : (
          <div className="space-y-2">
            {activity.runs.map((r) => (
              <details key={r.id} className="group rounded-xl border border-border/60 bg-card px-4 py-3">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-sm font-medium">{r.goal}</span>
                  <Badge variant="secondary" className="font-normal">{RUN_STATUS[r.status] ?? r.status}</Badge>
                  <span className="text-[12px] text-muted-foreground">
                    {r.trigger === "schedule" ? "scheduled · " : ""}
                    {formatDistanceToNow(r.startedAt, { addSuffix: true })} · {r.searches} searches · {r.verified} verified, {r.downgraded} unverified · {formatMicros(r.costMicros)}
                  </span>
                </summary>
                {r.summary && <p className="mt-3 text-[13px] leading-relaxed">{r.summary}</p>}
                {r.error && <p className="mt-2 text-[13px] text-rose-700 dark:text-rose-400">{r.error}</p>}
                {r.steps.length > 0 && (
                  <ol className="mt-3 space-y-1 border-t border-border/50 pt-3 text-[12px] text-muted-foreground">
                    {r.steps.map((st) => (
                      <li key={st.id} className={st.ok ? "" : "text-amber-700 dark:text-amber-400"}>
                        {st.index}. {stepLine(st)}
                      </li>
                    ))}
                  </ol>
                )}
              </details>
            ))}
          </div>
        )}
      </section>

      <SectionLabel>Approval queue &amp; audit log</SectionLabel>
      {queue.length === 0 && history.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nothing queued. Research and scoring actions on accounts wait here for approval according to your autonomy mode.
        </p>
      ) : (
        <div className="space-y-8">
          {queue.length > 0 && (
            <section>
              <div className="mb-3 flex items-center gap-2">
                <h2 className="text-sm font-semibold">Needs attention</h2>
                <Badge variant="secondary" className="bg-amber-50 font-normal text-amber-700">
                  {queue.length}
                </Badge>
              </div>
              <div className="space-y-2">
                {queue.map((a) => (
                  <ActionRow key={a.id} action={a} />
                ))}
              </div>
            </section>
          )}

          {history.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-semibold">Audit log</h2>
              <div className="space-y-2">
                {history.map((a) => (
                  <ActionRow key={a.id} action={a} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </>
  );
}
